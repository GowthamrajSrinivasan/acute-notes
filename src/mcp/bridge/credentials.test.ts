import { describe, expect, it, vi } from "vitest";
import { CredentialStore, DEFAULT_SECRET_URL_TTL_MS, PAIRING_CODE_TTL_MS, TOKEN_PREFIX, isOwnerBound, mintOwnerBoundToken, mintPairingCode, mintToken } from "./credentials";
import { RateLimiter } from "./rateLimit";

const SECRET_A = "a".repeat(64);
const SECRET_B = "b".repeat(64);

describe("owner-bound tokens (taken back after a server restart)", () => {
  it("look like any other token, and prove only the owner, workspace and kind they were minted for", () => {
    const tokens = new Set(Array.from({ length: 100 }, () => mintOwnerBoundToken(SECRET_A, "ns_a", "bearer")));
    expect(tokens.size).toBe(100);
    const token = [...tokens][0]!;
    expect(token).toMatch(new RegExp(`^${TOKEN_PREFIX}[A-Za-z0-9_-]{43}$`));
    expect(isOwnerBound(token, SECRET_A, "ns_a", "bearer")).toBe(true);
    expect(isOwnerBound(token, SECRET_B, "ns_a", "bearer")).toBe(false); // another owner
    expect(isOwnerBound(token, SECRET_A, "ns_b", "bearer")).toBe(false); // another workspace
    expect(isOwnerBound(token, SECRET_A, "ns_a", "secret-url")).toBe(false); // another kind
    expect(isOwnerBound(mintToken(), SECRET_A, "ns_a", "bearer")).toBe(false); // a random (older) token
    const tampered = token.slice(0, -2) + (token.endsWith("AA") ? "BB" : "AA");
    for (const bad of [tampered, token.slice(0, -1), `${token}x`, "", null, 42]) expect(isOwnerBound(bad, SECRET_A, "ns_a", "bearer")).toBe(false);
  });

  it("adopt: a restarted store takes back its owner's credential, with its id, scope and expiry", () => {
    const before = new CredentialStore();
    const bearer = before.issue("ns_a", { kind: "bearer", scope: "propose", ttlMs: null, token: mintOwnerBoundToken(SECRET_A, "ns_a", "bearer") });
    const after = new CredentialStore(); // the restart
    expect(after.authenticate(bearer.token)).toBeNull();
    expect(after.adopt("ns_a", { id: bearer.id, token: bearer.token, kind: "bearer", scope: "propose", expiresAt: null })).toMatchObject({ id: bearer.id, kind: "bearer" });
    expect(after.authenticate(bearer.token)).toEqual({ workspaceId: "ns_a", credentialId: bearer.id, kind: "bearer", scope: "propose" });
    expect(after.isValid("ns_a", bearer.id)).toBe(true);
    // Again: the same one, nothing new.
    expect(after.adopt("ns_a", { id: bearer.id, token: bearer.token, kind: "bearer", scope: "propose", expiresAt: null })?.id).toBe(bearer.id);
    expect(after.list("ns_a")).toHaveLength(1);
  });

  it("adopt refuses an expired, revoked, malformed or colliding credential", () => {
    const now = 1_000_000;
    const store = new CredentialStore(() => now);
    const held = (id: string, extra: { expiresAt?: number | null; token?: string } = {}) => ({ id, token: extra.token ?? mintOwnerBoundToken(SECRET_A, "ns_a", "bearer"), kind: "bearer" as const, scope: "propose" as const, expiresAt: extra.expiresAt ?? null });
    expect(store.adopt("ns_a", held("AAAAAAAAAAAA", { expiresAt: now }))).toBeNull(); // expired
    expect(store.adopt("ns_a", held("short"))).toBeNull(); // malformed id
    expect(store.adopt("ns_a", held("AAAAAAAAAAAA", { token: "acm_nope" }))).toBeNull(); // malformed token
    // Revoked since this store started: never taken back.
    const revoked = store.issue("ns_a", { kind: "bearer", scope: "propose", token: mintOwnerBoundToken(SECRET_A, "ns_a", "bearer") });
    store.revoke("ns_a", revoked.id);
    expect(store.adopt("ns_a", { id: revoked.id, token: revoked.token, kind: "bearer", scope: "propose", expiresAt: null })).toBeNull();
    // A token another workspace holds, or an id another credential has: refused, and the holder is untouched.
    const other = store.issue("ns_b", { kind: "bearer", scope: "propose" });
    expect(store.adopt("ns_a", { id: "BBBBBBBBBBBB", token: other.token, kind: "bearer", scope: "propose", expiresAt: null })).toBeNull();
    expect(store.adopt("ns_a", held(other.id))).toBeNull();
    expect(store.authenticate(other.token)?.workspaceId).toBe("ns_b");
  });
});

describe("CredentialStore", () => {
  it("mints unpredictable, distinct tokens from the CSPRNG (32 bytes, base64url)", () => {
    const tokens = new Set(Array.from({ length: 200 }, mintToken));
    expect(tokens.size).toBe(200);
    for (const t of tokens) expect(t).toMatch(new RegExp(`^${TOKEN_PREFIX}[A-Za-z0-9_-]{43}$`));
    for (let i = 0; i < 50; i++) expect(mintPairingCode()).toMatch(/^[A-HJKMNP-TV-Z2-9]{8}$/);
  });

  it("returns a credential's plaintext once, and authenticates it to the workspace and scope it was issued for", () => {
    const store = new CredentialStore();
    const issued = store.issue("ws_a", { kind: "bearer", scope: "propose" });
    expect(store.authenticate(issued.token)).toEqual({ workspaceId: "ws_a", credentialId: issued.id, kind: "bearer", scope: "propose" });
    // The listing (what the owner sees later) never contains the token.
    expect(JSON.stringify(store.list("ws_a"))).not.toContain(issued.token);
    expect(store.list("ws_b")).toEqual([]);
  });

  it("refuses unknown, malformed, or wrong-kind tokens", () => {
    const store = new CredentialStore();
    const bearer = store.issue("ws_a", { kind: "bearer", scope: "propose" });
    for (const bad of [null, undefined, "", "acm_", "acm_nope", bearer.token.slice(0, -1), bearer.token + "x", "x".repeat(500)]) expect(store.authenticate(bad)).toBeNull();
    expect(store.authenticate(bearer.token, ["secret-url"])).toBeNull();
    expect(store.authenticate(bearer.token, ["bearer", "oauth"])).not.toBeNull();
  });

  it("expires credentials (secret URLs by default) and reports it", () => {
    let now = 1_000;
    const store = new CredentialStore(() => now);
    const url = store.issue("ws_a", { kind: "secret-url", scope: "read" });
    expect(url.expiresAt).toBe(1_000 + DEFAULT_SECRET_URL_TTL_MS);
    expect(store.issue("ws_a", { kind: "bearer", scope: "propose" }).expiresAt).toBeNull();
    const revoked = vi.fn();
    store.onRevoked(revoked);
    now += DEFAULT_SECRET_URL_TTL_MS - 1;
    expect(store.authenticate(url.token)).not.toBeNull();
    now += 2;
    expect(store.authenticate(url.token)).toBeNull();
    expect(revoked).toHaveBeenCalledWith("ws_a", url.id);
  });

  it("revokes at once, only within its own workspace, and tells listeners", () => {
    const store = new CredentialStore();
    const a = store.issue("ws_a", { kind: "bearer", scope: "propose" });
    const b = store.issue("ws_b", { kind: "bearer", scope: "propose" });
    const revoked = vi.fn();
    store.onRevoked(revoked);
    expect(store.revoke("ws_b", a.id)).toBe(false); // another workspace's owner can't revoke it
    expect(store.authenticate(a.token)).not.toBeNull();
    expect(store.revoke("ws_a", a.id)).toBe(true);
    expect(store.authenticate(a.token)).toBeNull();
    expect(revoked).toHaveBeenCalledWith("ws_a", a.id);
    expect(store.authenticate(b.token)).not.toBeNull();
    expect(store.revokeAll("ws_b")).toBe(1);
    expect(store.authenticate(b.token)).toBeNull();
  });

  it("pairing codes are single-use, expire, and name their workspace", () => {
    let now = 0;
    const store = new CredentialStore(() => now);
    const { code } = store.createPairingCode("ws_a");
    expect(store.redeemPairingCode("WRONG123")).toBeNull();
    expect(store.redeemPairingCode(code.toLowerCase())).toBe("ws_a");
    expect(store.redeemPairingCode(code)).toBeNull(); // used
    const second = store.createPairingCode("ws_b").code;
    now += PAIRING_CODE_TTL_MS + 1;
    expect(store.redeemPairingCode(second)).toBeNull();
  });
});

describe("RateLimiter", () => {
  it("allows `limit` hits per window per key, then blocks until the window passes", () => {
    let now = 0;
    const limiter = new RateLimiter(3, 1000, () => now);
    expect([1, 2, 3, 4].map(() => limiter.hit("k"))).toEqual([true, true, true, false]);
    expect(limiter.blocked("k")).toBe(true);
    expect(limiter.hit("other")).toBe(true);
    now += 1000;
    expect(limiter.blocked("k")).toBe(false);
    expect(limiter.hit("k")).toBe(true);
  });
});
