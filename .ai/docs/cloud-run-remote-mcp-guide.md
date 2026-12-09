# Google Cloud Run Remote MCP Setup, Deployment & Cloud Client Integration Guide

**Audience:** AI Agents & Engineers  
**Reference Implementation:** `agentic-canva` (`packages/mcp-server`)  
**Target Clients:** Cloud-hosted MCP clients (ChatGPT Web Connectors, Claude.ai Remote MCP Integrations) as well as local/desktop MCP clients.

This document explains how `agentic-canva` sets up, containerizes, and deploys its MCP server on **Google Cloud Run**, and provides a complete blueprint an AI agent can follow to expose *any* MCP server to cloud versions of ChatGPT, Claude, and similar MCP clients.

---

## Table of Contents

1. [Architecture Overview (Reference Setup)](#1-architecture-overview-reference-setup)
2. [Google Cloud Run Setup & Containerization](#2-google-cloud-run-setup--containerization)
3. [How We Deploy Changes](#3-how-we-deploy-changes)
4. [HTTP Gateway, Transport & Auth in `agentic-canva`](#4-http-gateway-transport--auth-in-agentic-canva)
5. [Agent Guide: Exposing Your MCP Server to Cloud ChatGPT & Claude.ai](#5-agent-guide-exposing-your-mcp-server-to-cloud-chatgpt--claudeai)
   - [5.1 Transport Requirements (Streamable HTTP vs. SSE)](#51-transport-requirements-streamable-http-vs-sse)
   - [5.2 Authentication for Cloud Clients (OAuth 2.1 vs. No-Auth)](#52-authentication-for-cloud-clients-oauth-21-vs-no-auth)
   - [5.3 Cloud Run Scaling & Session Affinity](#53-cloud-run-scaling--session-affinity)
6. [Step-by-Step Instructions to Connect Cloud Clients](#6-step-by-step-instructions-to-connect-cloud-clients)
7. [Verification & Troubleshooting Checklist](#7-verification--troubleshooting-checklist)
8. [Acute-Notes Cloud Run Remote MCP Implementation](#8-acute-notes-cloud-run-remote-mcp-implementation)

---

## 1. Architecture Overview (Reference Setup)

In `agentic-canva`, the MCP server (`packages/mcp-server/src/index.ts`) supports **dual-transport execution** from a single codebase:

| Mode | Trigger | Transport | Persistence & Storage | Auth |
| :--- | :--- | :--- | :--- | :--- |
| **Local CLI / IDE** | `PORT` is unset | `StdioServerTransport` | Local / In-memory or local config | Permissive `local_user` context |
| **Cloud Run Remote** | `PORT` is set (e.g. `8080`) AND `ENABLE_REMOTE_GATEWAY=true` | Express HTTP + `SSEServerTransport` (`/sse`, `/message`, `/mcp`) | Firestore (`FirestoreDesignRepository`) + GCS (`FirebaseCloudStorageAdapter`) | Firebase ID Token (`Bearer`) with default workspace fallback |

When running on Cloud Run, the server exposes a public HTTPS URL:
```text
https://<service-name>-<project-number>.<region>.run.app
```
For example, our staging deployment runs at:
```text
https://agentic-canva-mcp-staging-528782876625.us-central1.run.app
```

---

## 2. Google Cloud Run Setup & Containerization

### 2.1 Multi-Stage `Dockerfile`

Our `Dockerfile` (at repository root) uses a two-stage `node:20-slim` build:

```dockerfile
# Stage 1: Build & compile TypeScript workspaces
FROM node:20-slim AS builder

WORKDIR /app

COPY package.json package-lock.json ./
COPY packages ./packages
COPY apps ./apps

# --force bypasses macOS/Darwin-specific optional/devDependencies (e.g. @rolldown/binding-darwin-arm64)
# when installing inside a Linux container.
RUN npm install --force

# Compile workspace packages in dependency order
RUN npx tsc -p packages/design-core/tsconfig.json && \
    npx tsc -p packages/persistence-core/tsconfig.json && \
    npx tsc -p packages/asset-system/tsconfig.json && \
    npx tsc -p packages/brand-system/tsconfig.json && \
    npx tsc -p packages/template-engine/tsconfig.json && \
    npx tsc -p packages/content-intelligence/tsconfig.json && \
    npx tsc -p packages/ai-provider/tsconfig.json && \
    npx tsc -p packages/ai-critic/tsconfig.json && \
    npx tsc -p packages/observability/tsconfig.json && \
    npx tsc -p packages/renderer-adapter/tsconfig.json && \
    npx tsc -p packages/media-engine/tsconfig.json && \
    npx tsc -p packages/mcp-server/tsconfig.json

# Stage 2: Minimal runtime image
FROM node:20-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV ENABLE_REMOTE_GATEWAY=true
ENV PORT=8080

# System dependencies required by our media/rendering tools (skip if your MCP doesn't need them)
RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    ffmpeg \
    fonts-liberation \
    fonts-noto-core \
    tesseract-ocr \
    tesseract-ocr-san \
    tesseract-ocr-hin \
    && rm -rf /var/lib/apt/lists/*
ENV CHROME_BIN=/usr/bin/chromium
ENV ENABLE_REMOTION_RENDERER=true

COPY package.json package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages

EXPOSE 8080

CMD ["node", "packages/mcp-server/dist/index.js"]
```

### 2.2 `.dockerignore` and `.gcloudignore`

Both `.dockerignore` and `.gcloudignore` exclude build artifacts, local env files, and `node_modules` so `gcloud run deploy --source .` uploads cleanly and builds inside Cloud Build:

```text
.git
.gitignore
node_modules
**/node_modules
dist
**/dist
.next
firestore-debug.log
test_output.log
.env
.env.local
.env.*.local
```

### 2.3 Cloud Run Service Configuration

Our deployment script (`scripts/deploy-staging.sh`) provisions and updates the Cloud Run service with:

- **`--source .`**: Uses Cloud Build with the root `Dockerfile` (no local Docker daemon required).
- **`--platform managed`**: Fully managed Cloud Run.
- **`--allow-unauthenticated`**: Allows public HTTPS requests to reach the Express app (required so external MCP clients like ChatGPT and Claude can connect without GCP IAM tokens; authentication is handled at the application layer).
- **`--memory=4Gi --cpu=2`**: Allocates sufficient memory/CPU for rendering workloads (lighter MCP servers can use `512Mi`–`1Gi` and `1` CPU).
- **`--no-cpu-throttling`**: Keeps CPU allocated between requests so background tasks and long-lived SSE/HTTP streams do not stall.
- **`--timeout=600`**: Sets a 10-minute request timeout (default is 300s) to support long-lived SSE connections and heavy tool calls.
- **Runtime Environment Variables**:
  - `ENABLE_REMOTE_GATEWAY=true` (safety gate required by `index.ts` before binding `PORT`)
  - `NODE_ENV=production`
  - `FIREBASE_STORAGE_BUCKET=<project-id>.firebasestorage.app`
  - Optional API keys (e.g. `AICREDITS_API_KEY`, `OPENROUTER_API_KEY`)

### 2.4 GCP / Firebase Credentials Inside Cloud Run

Because the service runs on Google Cloud Run, `firebase-admin` initializes with Application Default Credentials (ADC) automatically:

```ts
import { initializeApp, getApps } from 'firebase-admin/app';
if (getApps().length === 0) {
  initializeApp();
}
```

Ensure the Cloud Run service account (default Compute Engine service account or a dedicated service account) has IAM permissions for any GCP services your MCP uses (e.g., Cloud Firestore, Cloud Storage).

---

## 3. How We Deploy Changes

Every code change is deployed from the repository root using `scripts/deploy-staging.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail

PROJECT_ID="${GOOGLE_CLOUD_PROJECT:-agentic-canvas-app}"
REGION="${CLOUD_RUN_REGION:-us-central1}"
SERVICE_NAME="${CLOUD_RUN_SERVICE:-agentic-canva-mcp-staging}"
BUCKET_NAME="${FIREBASE_STORAGE_BUCKET:-${PROJECT_ID}.firebasestorage.app}"

ENV_VARS="ENABLE_REMOTE_GATEWAY=true,NODE_ENV=production,FIREBASE_STORAGE_BUCKET=${BUCKET_NAME}"

if [[ -n "${AICREDITS_API_KEY:-}" ]]; then
  ENV_VARS="${ENV_VARS},AICREDITS_API_KEY=${AICREDITS_API_KEY}"
fi

if [[ -n "${OPENROUTER_API_KEY:-}" ]]; then
  ENV_VARS="${ENV_VARS},OPENROUTER_API_KEY=${OPENROUTER_API_KEY}"
fi

gcloud run deploy "${SERVICE_NAME}" \
  --source . \
  --project "${PROJECT_ID}" \
  --region "${REGION}" \
  --platform managed \
  --allow-unauthenticated \
  --memory=4Gi \
  --cpu=2 \
  --no-cpu-throttling \
  --timeout=600 \
  --set-env-vars "${ENV_VARS}"
```

### Standard Deployment Workflow

1. **Verify local build & tests** before deploying:
   ```bash
   npm run build
   npm test
   ```
2. **Ensure `gcloud` is authenticated and pointing at the right project**:
   ```bash
   gcloud auth list
   gcloud config set project agentic-canvas-app
   ```
3. **Run the deploy script** (passing any optional runtime secrets via environment variables):
   ```bash
   ./scripts/deploy-staging.sh
   ```
4. **Verify the live revision**:
   ```bash
   curl -s https://agentic-canva-mcp-staging-528782876625.us-central1.run.app/health
   ```
   Expected response:
   ```json
   {"status":"ok","activeSessions":0,"server":"Agentic Canva MCP Server"}
   ```

---

## 4. HTTP Gateway, Transport & Auth in `agentic-canva`

In `packages/mcp-server/src/index.ts` (`createMcpExpressApp`), the Express app is structured as follows:

1. **CORS**: `app.use(cors())` enabled globally.
2. **Scoped Body Parsing (Critical Gotcha)**:
   - `express.json({ limit: '2mb' })` is mounted **only** on `/mcp`, **not** globally and **not** on `/message`.
   - Reason: `SSEServerTransport.handlePostMessage(req, res)` reads the raw request stream directly. A global `app.use(express.json())` consumes the stream and causes `SSEServerTransport` to hang or fail with `stream is not readable`.
3. **Session Isolation**:
   - A `Map<string, { transport: SSEServerTransport; server: McpServer; authContext: AuthContext }>` (`sessionTransports`) stores one dedicated `McpServer` + transport instance per `sessionId`.
   - `res.on("close", cleanup)` and `req.on("close", cleanup)` remove the session and close the `McpServer` when the client disconnects.
4. **Endpoints**:
   - `GET /sse` & `GET /mcp`: Opens an SSE stream (`new SSEServerTransport("/message", res)`).
   - `POST /message` & `POST /mcp`: Looks up `req.query.sessionId`, checks session ownership if authenticated, and calls `session.transport.handlePostMessage(req, res)`.
   - `GET /.well-known/mcp.json`: Publishes server metadata, auth endpoints, and transport endpoints.
   - `GET /health`: Returns `{ status: "ok", activeSessions, server }`.
   - `GET /auth/login`, `GET /auth/device`, `GET /auth/me`: Browser-based Firebase Google Sign-In and token inspection (`packages/mcp-server/src/firebase-auth.ts`).
   - `GET /media/download`: Serves rendered files/media via HMAC-SHA256 signed HTTPS URLs (`packages/mcp-server/src/media-download.ts`) so cloud LLM clients can fetch generated assets without GCP credentials.
5. **Authentication Behavior**:
   - `createFirebaseAuthResolver` verifies `Authorization: Bearer <firebase-id-token>` via `firebase-admin/auth` (`verifyIdToken(token, true)`) and loads workspace memberships from Firestore (`users/{uid}/memberships`).
   - If no `Authorization` header is sent on `/sse` (e.g. a cloud client without token support), `handleSseConnection` currently falls back to a default `chatgpt_user` context scoped to `ws_acute_posts` and `default`.
   - For desktop/local clients that *can* run a local command, `packages/mcp-server/src/bridge.ts` provides a `Stdio-to-SSE` bridge that refreshes Firebase ID tokens automatically using `FIREBASE_REFRESH_TOKEN`.

---

## 5. Agent Guide: Exposing Your MCP Server to Cloud ChatGPT & Claude.ai

If you are an AI agent tasked with exposing **another** MCP server to **cloud-hosted ChatGPT (ChatGPT Web)** and **cloud-hosted Claude (Claude.ai)**, follow these requirements carefully. Unlike local desktop apps, cloud clients connect **directly from OpenAI/Anthropic servers** to your Cloud Run HTTPS URL—they **cannot** run a local `stdio` command or a local token-refresh bridge.

### 5.1 Transport Requirements (Streamable HTTP vs. SSE)

Modern cloud MCP clients (ChatGPT Web Connectors and Claude.ai Remote MCP) use the **MCP Streamable HTTP** transport (`2025-03-26` spec) on a single `/mcp` endpoint, with legacy **HTTP+SSE** (`/sse` + `/message`) as a fallback.

Using `@modelcontextprotocol/sdk` (`>=1.10+`):

1. **Implement Streamable HTTP on `/mcp`** using `StreamableHTTPServerTransport` from `@modelcontextprotocol/sdk/server/streamableHttp.js`:
   - Handle `POST /mcp` (JSON-RPC requests), `GET /mcp` (optional server-initiated SSE stream), and `DELETE /mcp` (session termination).
   - **Stateless mode (recommended for Cloud Run auto-scaling)**: Pass `sessionIdGenerator: undefined` to `StreamableHTTPServerTransport` and create a fresh `McpServer` + transport per request (closing on `res.on('close')`). This avoids all multi-instance session-loss issues on Cloud Run.
   - **Stateful mode**: Generate a `sessionId` (via `randomUUID()`), store `{ transport, server }` in a `Map`, and expose the `Mcp-Session-Id` header in CORS:
     ```ts
     app.use(cors({
       origin: '*',
       exposedHeaders: ['Mcp-Session-Id'],
       allowedHeaders: ['Content-Type', 'Authorization', 'Mcp-Session-Id', 'MCP-Protocol-Version'],
     }));
     ```
2. **Optionally keep Legacy SSE on `/sse` + `/message`**:
   - Use `SSEServerTransport("/message", res)` on `GET /sse` and `transport.handlePostMessage(req, res)` on `POST /message`.
   - **Never** mount `express.json()` globally if you use `SSEServerTransport`—only mount `express.json()` on `/mcp` or routes that need it.
3. **Return `405 Method Not Allowed`** or proper JSON-RPC errors if a client sends an unsupported method, and **bind to `0.0.0.0`** (Express `app.listen(port)` binds to `::` / `0.0.0.0` by default when host is omitted).

### 5.2 Authentication for Cloud Clients (OAuth 2.1 vs. No-Auth)

Cloud ChatGPT and Claude.ai support two main patterns when adding a remote MCP URL:

#### Option A: OAuth 2.1 with PKCE + Dynamic Client Registration (Production / Multi-Tenant)
Both Claude.ai and ChatGPT Web implement the **MCP Authorization specification** (OAuth 2.1 + PKCE + RFC 9728 / RFC 8414 / RFC 7591). To support OAuth login directly inside ChatGPT or Claude.ai:
1. Return `401 Unauthorized` with `WWW-Authenticate: Bearer resource_metadata="https://<your-domain>/.well-known/oauth-protected-resource"` on unauthenticated `/mcp` requests.
2. Serve **`GET /.well-known/oauth-protected-resource`**:
   ```json
   {
     "resource": "https://<your-domain>/mcp",
     "authorization_servers": ["https://<your-domain>"]
   }
   ```
3. Serve **`GET /.well-known/oauth-authorization-server`** (pointing to your authorization, token, and registration endpoints):
   ```json
   {
     "issuer": "https://<your-domain>",
     "authorization_endpoint": "https://<your-domain>/oauth/authorize",
     "token_endpoint": "https://<your-domain>/oauth/token",
     "registration_endpoint": "https://<your-domain>/oauth/register",
     "response_types_supported": ["code"],
     "grant_types_supported": ["authorization_code", "refresh_token"],
     "code_challenge_methods_supported": ["S256"],
     "token_endpoint_auth_methods_supported": ["none", "client_secret_post"]
   }
   ```
4. Implement `/oauth/register` (Dynamic Client Registration—allow ChatGPT/Claude redirect URIs), `/oauth/authorize` (user login/consent + PKCE `code_challenge`), and `/oauth/token` (exchange code + `code_verifier` for an access token & refresh token).
   - Note: `@modelcontextprotocol/sdk/server/auth` provides `mcpAuthRouter` and OAuth helper primitives you can wire to your identity provider.

#### Option B: No-Auth / Default Context (Internal / Rapid Prototyping)
If the MCP server is single-tenant, non-sensitive, or scoped to a dedicated staging workspace:
- Select **"No authentication"** in ChatGPT / Claude.ai.
- In your Express handler, if `Authorization` is absent, assign a restricted default `AuthContext` (as `agentic-canva` does for `chatgpt_user` on `ws_acute_posts`).
- **Warning:** Because Cloud Run uses `--allow-unauthenticated`, anyone with the URL can invoke tools in No-Auth mode. Never expose destructive or sensitive multi-tenant data without OAuth or a secret token.

### 5.3 Cloud Run Scaling & Session Affinity

Cloud Run scales horizontally by spinning up multiple container instances. If your MCP server holds sessions in an in-memory `Map` (required by `SSEServerTransport` and stateful `StreamableHTTPServerTransport`):
- **Best fix:** Use **stateless `StreamableHTTPServerTransport`** (`sessionIdGenerator: undefined`), which works across any number of Cloud Run instances.
- **Alternative (if using stateful SSE or stateful Streamable HTTP):** Pin Cloud Run to a single instance or enable session affinity:
  ```bash
  gcloud run deploy <SERVICE_NAME> \
    ... \
    --max-instances=1 \
    --session-affinity
  ```
- **Cold-start prevention:** Cloud MCP clients have strict connection timeouts (often 10–30s). If cold starts exceed a few seconds, add `--min-instances=1` to keep one warm container running.
- **Long-lived connections:** Always set `--timeout=600` (or up to `3600`) and `--no-cpu-throttling`.

---

## 6. Step-by-Step Instructions to Connect Cloud Clients

Once your Cloud Run service is deployed and healthy at `https://<your-service-url>`:

### Connecting in ChatGPT (Web — Cloud)
1. Open **ChatGPT** on the web (`chatgpt.com`).
2. Go to **Settings -> Apps / Connectors -> Advanced settings** and enable **Developer mode** (if required by your workspace/plan).
3. Click **Create** (or **Add Connector**):
   - **Name:** Your MCP server name (e.g., `Agentic Canva` / `Acute Notes`).
   - **MCP Server URL:** `https://<your-service-url>/mcp` (or `https://<your-service-url>/api/mcp` for Acute Notes).
   - **Authentication:** Select **OAuth** (if you implemented OAuth 2.1 + DCR) or **No authentication** (using a secret URL `/api/mcp/s/<token>` in Acute Notes).
4. Save and start a new chat, enable the connector from the **+** / **Tools** menu, and test a read-only tool call.

### Connecting in Claude.ai (Web — Cloud)
1. Open **Claude** on the web (`claude.ai`).
2. Go to **Settings -> Connectors** (or **Integrations**).
3. Click **Add custom connector**:
   - **Name:** Your MCP server name.
   - **Remote MCP Server URL:** `https://<your-service-url>/mcp` (or `https://<your-service-url>/api/mcp` for Acute Notes).
   - If using OAuth, complete the OAuth consent flow when prompted (Claude.ai redirects to `https://claude.ai/api/mcp/auth_callback`).
4. Enable the connector in a new conversation and verify tool discovery.

---

## 7. Verification & Troubleshooting Checklist

Run these checks after every Cloud Run deployment:

1. **Health Check:**
   ```bash
   curl -i https://<your-service-url>/api/health
   ```
   Must return `HTTP/2 200` without requiring GCP IAM auth.

2. **Streamable HTTP Handshake Check (`/api/mcp` or `/mcp`):**
   ```bash
   curl -i -X POST https://<your-service-url>/api/mcp \
     -H "Content-Type: application/json" \
     -H "Accept: application/json, text/event-stream" \
     -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl-test","version":"1.0.0"}}}'
   ```

3. **Check Cloud Run Logs on Errors:**
   ```bash
   gcloud run services logs read <SERVICE_NAME> \
     --project <PROJECT_ID> \
     --region <REGION> \
     --limit 50
   ```

### Common Pitfalls
- **`403 Forbidden` from Google Frontend (HTML page):** You forgot `--allow-unauthenticated` on `gcloud run deploy`.
- **`404 Session not found` on `POST /message`:** Multiple Cloud Run instances are running while sessions are stored in-memory. Switch to stateless `StreamableHTTPServerTransport` or set `--max-instances=1 --session-affinity`.
- **`stream is not readable` on `POST /message`:** `express.json()` middleware is mounted globally and consumed the request body before `SSEServerTransport` could read it.
- **Container exits on startup:** `PORT` is set by Cloud Run (`8080`), so ensure your server reads `process.env.PORT`.
- **Linux build fails on macOS `package-lock.json`:** Use `npm install --force` (or `--omit=optional` if appropriate) in the `Dockerfile` builder stage to skip Darwin-only native bindings.

---

## 8. Acute-Notes Cloud Run Remote MCP Implementation

Acute-Notes exposes its workspace MCP bridge over Streamable HTTP (`/api/mcp` with OAuth 2.1 + PKCE + DCR, and `/api/mcp/s/<token>` for secret-URL no-auth connectors):

- **OAuth Redirect URIs (`src/mcp/bridge/oauth.ts`)**: Allows both ChatGPT (`https://chatgpt.com/connector_platform_oauth_redirect`, `https://chatgpt.com/connector/oauth/*`) and Claude.ai (`https://claude.ai/api/mcp/auth_callback`, `https://claude.com/api/mcp/auth_callback`), plus `MCP_OAUTH_REDIRECT_URIS`.
- **Host Allowlist (`src/mcp/bridge/relay.ts`)**: `configuredHosts()` accepts `MCP_ALLOWED_HOSTS` and automatically includes the hostname of `MCP_PUBLIC_BASE_URL` when set.
- **CORS & `OPTIONS` Preflight (`src/mcp/bridge/http.ts`, `src/app/api/mcp/route.ts`, `src/app/api/mcp/s/[token]/route.ts`)**: Handles `OPTIONS` preflight and exposes `Mcp-Session-Id` for Streamable HTTP clients.
- **Health Endpoint (`src/app/api/health/route.ts`)**: `GET /api/health` returns `{ status: "ok", mcpEnabled, oauthEnabled }`.
- **Containerization & Deploy (`Dockerfile`, `.dockerignore`, `.gcloudignore`, `scripts/deploy-mcp-cloudrun.sh`)**: Builds Next.js in standalone mode (`ACUTE_CLOUD_RUN=1`) and deploys to Cloud Run with `--allow-unauthenticated`, `--max-instances=1`, `--session-affinity`, `--timeout=600`, `--no-cpu-throttling`, `MCP_FEATURE=on`, and `MCP_OAUTH_FEATURE=on`.
