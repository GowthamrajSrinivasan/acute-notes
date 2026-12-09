/**
 * The workspace owner's credential management (⋮ → MCP access), used only by the app's own pages: claim a workspace,
 * get its server-issued bearer credential, create/revoke secret URLs, list and revoke OAuth grants, and read a pairing
 * code for the OAuth approval page. Every action needs the workspace's owner secret and acts on that workspace only.
 * After a server restart, `ensure` takes back the bearer token and secret URL the owner's browser holds (when they were
 * minted for this owner), so configured clients keep working without a new token.
 * Gated by `MCP_FEATURE` (the pairing code additionally by `MCP_OAUTH_FEATURE`).
 */
import type { NextRequest } from "next/server";
import { isMcpOAuthEnabled } from "@/config/features";
import { isOwnerBound, mintOwnerBoundToken } from "@/mcp/bridge/credentials";
import { ownerFrom, ownerGate, ownerKey, requireOwner } from "@/mcp/bridge/owner";
import { getMcpServices } from "@/mcp/bridge/store";
import type { McpScope } from "@/mcp/bridge/protocol";

const MAX_SECRET_URL_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const noStore = { "cache-control": "no-store" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: noStore });

/** The bearer credential the owner's browser holds (`{ id, token }`), as sent with `ensure`; null when malformed. */
function heldBearer(value: unknown): { id: string; token: string } | null {
  const v = value as { id?: unknown; token?: unknown } | null;
  return v && typeof v === "object" && typeof v.id === "string" && typeof v.token === "string" ? { id: v.id, token: v.token } : null;
}

/** The secret URL the owner's browser holds, as sent with `ensure`; null when malformed (its expiry is capped as at issue). */
function heldSecretUrl(value: unknown): { id: string; token: string; scope: McpScope; expiresAt: number } | null {
  const v = value as { expiresAt?: unknown; scope?: unknown } | null;
  const held = heldBearer(value);
  if (!held || typeof v!.expiresAt !== "number" || (v!.scope !== "read" && v!.scope !== "propose")) return null;
  return { ...held, scope: v!.scope, expiresAt: Math.min(v!.expiresAt, Date.now() + MAX_SECRET_URL_TTL_MS) };
}

export async function POST(req: NextRequest): Promise<Response> {
  const services = getMcpServices();
  const refused = ownerGate(req, services);
  if (refused) return refused;
  let body: Record<string, unknown>;
  try {
    const parsed = (await req.json()) as unknown;
    if (typeof parsed !== "object" || parsed === null) throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const owner = ownerFrom(req, body);
  const action = body.action;
  const denied = requireOwner(req, owner, services);
  if (denied) return denied;
  // Everything below acts on this owner's namespace only (see `ownerKey`).
  const workspaceId = ownerKey(owner!);
  const { credentials, oauth } = services;

  const state = () => ({
    credentials: credentials.list(workspaceId),
    grants: oauth.grantsOf(workspaceId),
    oauthEnabled: isMcpOAuthEnabled(),
  });

  // Tokens minted here are bound to this owner (`mintOwnerBoundToken`), so they can be taken back after a restart.
  const issueBearer = () => credentials.issue(workspaceId, { kind: "bearer", scope: "propose", ttlMs: null, token: mintOwnerBoundToken(owner!.secret, workspaceId, "bearer") });

  switch (action) {
    case "ensure": {
      const held = heldBearer(body.bearer);
      const have = held?.id ?? (typeof body.bearerId === "string" ? body.bearerId : null);
      let bearer: ReturnType<typeof issueBearer> | null = null;
      if (!have || !credentials.isValid(workspaceId, have)) {
        // A restart empties the store: take back the token this owner holds (and gave its clients) rather than make them
        // copy a new one — only one minted for this owner (`isOwnerBound`), so a token someone else obtained can't be
        // registered in their namespace. Otherwise (none held, an older random token, revoked, taken) a new one.
        const adopted = held && isOwnerBound(held.token, owner!.secret, workspaceId, "bearer") && credentials.adopt(workspaceId, { ...held, kind: "bearer", scope: "propose", expiresAt: null });
        if (!adopted) bearer = issueBearer();
      }
      // The secret URL a remote client (ChatGPT) was given, likewise, with its own scope and expiry.
      const secret = heldSecretUrl(body.secretUrl);
      if (secret && !credentials.isValid(workspaceId, secret.id) && isOwnerBound(secret.token, owner!.secret, workspaceId, "secret-url")) {
        credentials.adopt(workspaceId, { ...secret, kind: "secret-url" });
      }
      return json({ bearer: bearer ? { id: bearer.id, token: bearer.token } : null, ...state() });
    }
    case "rotate-bearer": {
      credentials.revokeAll(workspaceId, ["bearer"]);
      const bearer = issueBearer();
      return json({ bearer: { id: bearer.id, token: bearer.token }, ...state() });
    }
    case "issue-secret-url": {
      const scope: McpScope = body.scope === "read" ? "read" : "propose";
      const ttl = typeof body.ttlMs === "number" && body.ttlMs > 0 ? Math.min(body.ttlMs, MAX_SECRET_URL_TTL_MS) : undefined;
      const credential = credentials.issue(workspaceId, { kind: "secret-url", scope, ...(ttl !== undefined ? { ttlMs: ttl } : {}), token: mintOwnerBoundToken(owner!.secret, workspaceId, "secret-url") });
      return json({ secretUrl: { id: credential.id, token: credential.token, expiresAt: credential.expiresAt, scope }, ...state() });
    }
    case "revoke": {
      const id = typeof body.credentialId === "string" ? body.credentialId : null;
      const grant = typeof body.grantId === "string" ? body.grantId : null;
      const ok = id ? credentials.revoke(workspaceId, id) : grant ? oauth.revokeGrant(workspaceId, grant) : false;
      return json({ revoked: ok, ...state() }, ok ? 200 : 404);
    }
    case "revoke-all": {
      oauth.revokeWorkspace(workspaceId);
      credentials.revokeAll(workspaceId);
      return json({ ...state() });
    }
    case "list":
      return json(state());
    case "pairing-code": {
      if (!isMcpOAuthEnabled()) return new Response("Not Found", { status: 404 });
      return json(credentials.createPairingCode(workspaceId));
    }
    default:
      return json({ error: "unknown_action" }, 400);
  }
}
