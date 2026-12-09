# First real ChatGPT MCP session: runbook (restricted profile, 2026-11-15)

**Authorized by the user, 2026-11-15:** one controlled session with the verified restricted profile.

**Not authorized:**
- full-write MCP;
- remote delete or revert;
- `sync_session`, `update_knowledge`, `get_weak_concepts`;
- production deployment or unrestricted exposure;
- paid evaluation runs;
- bypassing authentication, review or safety gates.

**Stop rule:** stop and record the failure evidence if any of these happen:
- the fingerprint changes;
- the ingress probe fails;
- the observed tool inventory differs from the verified 34.

## Roles

| Who | Does |
|---|---|
| **The integrator (Claude)** | Runs the gate script, the probes and the traffic capture, and writes the record |
| **You** | Restart the dev server, use the app UI (workspace, MCP access, secret URL, reviews) and ChatGPT (account connection, prompts) |

## Steps

**0. Before you start**
1. Integrator: `-Check` shows the restricted gate open at fingerprint
   `716f9a86ca0976a41641deebf2c17dc6b59dc7e4fbc7fec68051e12d145f84dd`.
2. Integrator: no other session is running browser tests on :3000.

**1. Open the tunnel (integrator)**
- Run `powershell -File scripts/chatgpt-mcp-session.ps1 -Start -Profile restricted`.
- This starts ngrok with `scripts/ngrok-mcp-policy.yml`, which passes only `/api/mcp/s/`.
- It writes the session block to `.env.local`: `MCP_ALLOWED_HOSTS`, `MCP_PUBLIC_BASE_URL`, `AI_HOST_MODE=server` and
  `MCP_REMOTE_PROFILE=restricted`.
- It then probes the public URL:
  - 12 unrelated paths must answer 404, including `/__nextjs_*`, `/api/embed/check`, `/api/ai/*`, `/api/mcp/bridge`
    and `/`;
  - the MCP path must answer something other than 404.
- **Any failure closes the window:** ngrok is stopped and the block removed.

**2. Restart the dev server (you)**
- `npx next dev -H 127.0.0.1`, so the session block takes effect.
- Integrator: `-Probe` again, and confirm the listener is still loopback-only.

**3. Workspace (you)**
- Create a new, disposable workspace and paste the known source
  `evaluation/knowledge-notes/cases/kn-01-idempotency-keys/source.md`.
- Visualize it, then Accept.

**4. MCP access (you)**
- In the app: menu > MCP access > On, then Create secret URL.
- Don't paste the secret URL anywhere but ChatGPT.

**5. Connect ChatGPT (you):** add the connector with the secret URL.

**6. Discovery check (integrator)**
- Run `node scripts/mcp-session-capture.mjs test-results/mcp-session-2026-11-15`.
- `toolsListed` must equal the 34 tools in `.ai/docs/mcp-remote-profile-2026-11-15.md`.
- If it differs, stop at step 10.

**7. Reads (you, in ChatGPT)**
- Ask for the workspace's notes, a specific block, and the source context of a claim.

**8. One non-destructive update (you)**
- Ask ChatGPT to change one block's wording.
- It must arrive as a proposal in the app's review bar. Accept it, then check one Undo restores the block.

**9. Stale-target conflict (you)**
1. Ask ChatGPT for another `update_block` on a block.
2. Before accepting, edit that block yourself in the app.
3. Reload the page. The proposal must still be pending.
4. Accept: the conflict must show Keep mine / Use proposed.
5. Choose **Keep mine**: your edit must stay.
6. Optionally repeat with **Use proposed**: written as one undo step.

**10. Close and clean up**
1. Integrator: capture traffic again for the full record.
2. Integrator: `powershell -File scripts/chatgpt-mcp-session.ps1 -Stop`. This stops ngrok and removes the session
   block.
3. You: in the app, MCP access > Revoke the secret URL, then turn MCP access off. Remove the connector in ChatGPT.
4. You: restart the dev server with `-H 127.0.0.1`.
5. Integrator: confirm there's no ngrok process, no session block in `.env.local`, and a loopback-only listener.
6. Integrator: confirm the revoked secret URL is refused, with a local request using tunnel-like headers.
7. Optionally, delete the disposable workspace.

## Record (integrator)

Written to `test-results/mcp-session-2026-11-15/`: `traffic.json` and `summary.json`, with the secret token and auth
headers redacted. Also a short session report:
- the tools discovered;
- each tool call and its result;
- review behaviour (proposal, conflict, persistence across reload, undo);
- any refusal;
- cleanup results.

**The full revert/delete fixes stay open.** The session is no evidence for them.
