/**
 * The post-commit steps run after the browser paints the commit, not inside the Accept click (performance audit
 * 2026-11-22), and a revision's steps never run twice: not while they are scheduled, and not while they run (a resume when
 * the index turns fresh, which could already overlap a running check before the deferral).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CommittedRevision } from "@/ai/changes/commit";

const index = vi.hoisted(() => ({ syncs: 0, fresh: Promise.resolve(true) as Promise<boolean> }));
vi.mock("@/search/liveIndex", () => ({
  syncCommitted: () => {
    index.syncs += 1;
    return { state: "fresh", verifiedAt: 1 };
  },
  whenIndexFresh: () => index.fresh,
}));
vi.mock("@/components/canvas/changeSetWriter", () => ({ changeSetCanvas: () => ({}) }));
vi.mock("@/persistence", () => ({ getPersistence: () => ({ meta: { get: async () => undefined, set: async () => undefined } }) }));

const { deferAfterCommit, onCommitted, resumeCheckJobs } = await import("./commitOnCanvas");
const { getCommitJournal } = await import("@/ai/changes/commit");

const home = { workspaceId: "ws", canvasId: "cv" } as never;
let n = 0;
function revision(): CommittedRevision {
  const id = `rev:defer_${++n}`;
  const r: CommittedRevision = { id, operationId: `defer_${n}`, canvasId: "cv", stepId: n, touched: ["el_a"], committedAt: 0, check: { id: `check:${id}`, status: "awaiting_checker", attempts: 0 } };
  getCommitJournal().record(r);
  return r;
}

describe("deferAfterCommit", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    index.syncs = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("does nothing inside the call: the index sync and the steps run once the next frame is done", async () => {
    const ran: string[] = [];
    const off = onCommitted((rev) => void ran.push(rev.id));
    const r = revision();

    deferAfterCommit(home, r);
    expect(index.syncs).toBe(0);
    expect(ran).toEqual([]);

    await vi.runAllTimersAsync();
    expect(index.syncs).toBe(1);
    expect(ran).toEqual([r.id]);
    expect(getCommitJournal().get(r.id)!.check.status).toBe("done");
    off();
  });

  it("a resume before the deferred steps run leaves the revision to them: its steps run once", async () => {
    const ran: string[] = [];
    const off = onCommitted((rev) => void ran.push(rev.id));
    const r = revision();

    deferAfterCommit(home, r);
    await resumeCheckJobs(home);
    expect(ran).toEqual([]);
    await vi.runAllTimersAsync();
    expect(ran).toEqual([r.id]);
    off();
  });

  it("a resume while a revision's steps are running doesn't start them again", async () => {
    const ran: string[] = [];
    let finish!: () => void;
    const off = onCommitted((rev) => {
      ran.push(rev.id);
      return new Promise<void>((res) => (finish = res));
    });
    const r = revision();

    deferAfterCommit(home, r);
    await vi.runAllTimersAsync();
    expect(ran).toEqual([r.id]);
    expect(getCommitJournal().get(r.id)!.check.status).toBe("pending");

    await resumeCheckJobs(home);
    expect(ran).toEqual([r.id]);

    finish();
    await vi.runAllTimersAsync();
    expect(getCommitJournal().get(r.id)!.check.status).toBe("done");
    off();
  });
});
