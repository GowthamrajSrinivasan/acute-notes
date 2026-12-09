/**
 * Warm Copilot clients (performance audit 2026-11-22). `CopilotHostRuntime` starts a client, opens one session, and stops
 * the client on every call. Measured with SDK 1.0.14 and no prompt sent, that costs ~1.2 s before the model is asked
 * (start 0.3 s, first session 0.75 s, stop 0.15 s), and ~2 s each when a 5-section note starts 5 at once. A session on a
 * client that is already started takes ~50 ms. Through the real runtime against a local mock provider: ~1,150 ms → ~72 ms a
 * call, 5 in parallel 2,080 ms → 84 ms (`clientReuse.spike.test.ts`).
 *
 * `pooledCopilotClients` is a `createClient` for `createCopilotHostRuntime` (whose code is frozen for the guard-smoke run,
 * `evaluation/update-engine/guard-smoke/FREEZE.json`, so the pool lives here and the runtime is unchanged). Each call
 * still gets its own hardened session; what it borrows is the started client under it:
 * - `start()` borrows the auth's warm client (starting one on first use); `stop()` gives it back. A client nobody has
 *   borrowed for `idleMs` is stopped. Every BYOK connection shares one client (the provider is set on the session); a
 *   GitHub token or the logged-in user each get their own.
 * - A single-attempt call (its guard is a client option, `requestHandler`) gets a client of its own, as before.
 * - A warm client that can no longer open a session (its process exited) is replaced once. Nothing has been sent to the
 *   model at that point, so it is not a retry of the request. A session whose request fails at the transport level takes
 *   its client out of the pool. A rate limit or a refusal arrives as a session event and doesn't.
 * - Each pooled client works in one isolated directory of its own, used by its sessions too, and removed when it stops.
 *   The directories the runtime makes for each call (`buildHardening`, twice a call) are removed when the call gives its
 *   client back: before, every call left two behind (19,697 found on one machine).
 */
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, sep } from "node:path";
import type { CopilotClientOptions, SessionConfig } from "@github/copilot-sdk";
import { createRealCopilotClient, type CopilotClientLike, type CopilotSessionLike } from "./copilotClient";
import { buildHardening } from "./hardening";

/** A warm client stops after this long without calls. */
export const CLIENT_IDLE_MS = 5 * 60_000;

/**
 * Removes a directory `buildHardening` made. Only an `acute-ai-host-` directory directly in the OS temp directory is ever
 * removed; anything else is left alone. Never throws.
 */
export function removeHostDirectory(dir: string | undefined): void {
  if (!dir) return;
  const full = resolve(dir);
  const name = full.slice(full.lastIndexOf(sep) + 1);
  if (resolve(full, "..") !== resolve(tmpdir()) || !name.startsWith("acute-ai-host-")) return;
  try {
    rmSync(full, { recursive: true, force: true });
  } catch {
    // Still in use or already gone: harmless, the OS cleans its temp directory.
  }
}

interface Entry {
  client: CopilotClientLike;
  directory: string;
  ready: Promise<void>;
  /** Calls holding it now. */
  active: number;
  /** Has opened a session before: failing to open one now is the client's fault, not the request's. */
  proven: boolean;
  /** Out of the pool: stopped once its last call gives it back. */
  retired: boolean;
  stopped: boolean;
  idle?: ReturnType<typeof setTimeout>;
}

export interface ClientPoolOptions {
  idleMs: number;
  /** The real client (tests give a fake). */
  create?: (options: CopilotClientOptions) => CopilotClientLike;
}

/** A `createClient` that lends warm clients (module doc). Each call of it is one runtime call's borrowing. */
export function pooledCopilotClients(options: ClientPoolOptions): (callOptions: CopilotClientOptions) => CopilotClientLike {
  const create = options.create ?? createRealCopilotClient;
  const pool = new Map<string, Entry>();

  const keyOf = (o: CopilotClientOptions) => (o.gitHubToken ? `token:${o.gitHubToken}` : o.useLoggedInUser === false ? "byok" : "user");

  function stopOnce(entry: Entry): void {
    if (entry.stopped) return;
    entry.stopped = true;
    void entry.client
      .stop()
      .catch(() => undefined)
      .finally(() => removeHostDirectory(entry.directory));
  }

  function markRetired(key: string, entry: Entry): void {
    entry.retired = true;
    if (pool.get(key) === entry) pool.delete(key);
    if (entry.idle) clearTimeout(entry.idle);
    entry.idle = undefined;
  }

  function acquire(key: string, callOptions: CopilotClientOptions): Entry {
    let entry = pool.get(key);
    if (!entry) {
      // The call's own options (auth, mode "empty"), in a directory of the client's own: the call's directories go with the call.
      const { isolatedDirectory } = buildHardening();
      const client = create({ ...callOptions, baseDirectory: isolatedDirectory, workingDirectory: isolatedDirectory });
      const created: Entry = { client, directory: isolatedDirectory, ready: client.start(), active: 0, proven: false, retired: false, stopped: false };
      // A client that fails to start leaves the pool (the next call starts another); the borrower sees the error.
      created.ready.catch(() => markRetired(key, created));
      pool.set(key, created);
      entry = created;
    }
    if (entry.idle) clearTimeout(entry.idle);
    entry.idle = undefined;
    entry.active++;
    return entry;
  }

  function giveBack(key: string, entry: Entry, healthy: boolean): void {
    entry.active--;
    if (!healthy) markRetired(key, entry);
    if (entry.retired) {
      if (entry.active === 0) stopOnce(entry);
      return;
    }
    if (entry.active === 0) {
      entry.idle = setTimeout(() => {
        markRetired(key, entry);
        if (entry.active === 0) stopOnce(entry);
      }, options.idleMs);
      // A warm client never keeps the process alive on its own.
      (entry.idle as { unref?: () => void }).unref?.();
    }
  }

  return (callOptions) => {
    // The directories this call's runtime made for it (client options and, later, session config).
    const callDirectories = new Set([callOptions.baseDirectory, callOptions.workingDirectory].filter((d): d is string => !!d));
    const cleanUp = () => {
      for (const dir of callDirectories) removeHostDirectory(dir);
    };

    if (callOptions.requestHandler) {
      // A single-attempt call: a client of its own, exactly as the runtime builds it; only its directories are cleaned up after.
      const own = create(callOptions);
      return {
        start: () => own.start(),
        listModels: () => own.listModels(),
        async createSession(config) {
          if (config.workingDirectory) callDirectories.add(config.workingDirectory);
          return own.createSession(config);
        },
        async stop() {
          try {
            return await own.stop();
          } finally {
            cleanUp();
          }
        },
      };
    }

    const key = keyOf(callOptions);
    let entry: Entry | null = null;
    let healthy = true;
    const borrow = async () => {
      entry = acquire(key, callOptions);
      try {
        await entry.ready;
      } catch (err) {
        giveBack(key, entry, false);
        entry = null;
        throw err;
      }
      return entry;
    };
    /** A session whose request fails at the transport level marks this call's client as possibly broken. */
    const watched = (session: CopilotSessionLike): CopilotSessionLike => ({
      ...session,
      sendAndWait: (o, timeoutMs) =>
        session.sendAndWait(o, timeoutMs).catch((err: unknown) => {
          healthy = false;
          throw err;
        }),
    });
    const sessionConfig = (config: SessionConfig, e: Entry): SessionConfig => {
      if (config.workingDirectory) callDirectories.add(config.workingDirectory);
      return { ...config, workingDirectory: e.directory };
    };

    return {
      async start() {
        try {
          await borrow();
        } catch (err) {
          // The runtime calls stop() only after a successful start: this call's directories go now.
          cleanUp();
          throw err;
        }
      },
      async listModels() {
        return (entry ?? (await borrow())).client.listModels();
      },
      async createSession(config) {
        const first = entry ?? (await borrow());
        try {
          const session = await first.client.createSession(sessionConfig(config, first));
          first.proven = true;
          return watched(session);
        } catch (err) {
          if (!first.proven) {
            // A client that never opened a session: the error is the caller's, and the client isn't kept.
            healthy = false;
            throw err;
          }
          // A warm client that worked before can't open a session now: replace it once (nothing was sent yet).
          giveBack(key, first, false);
          entry = null;
          const next = await borrow();
          const session = await next.client.createSession(sessionConfig(config, next));
          next.proven = true;
          return watched(session);
        }
      },
      async stop() {
        if (entry) giveBack(key, entry, healthy);
        entry = null;
        cleanUp();
        return [];
      },
    };
  };
}
