import { afterEach, describe, expect, it, vi } from "vitest";
import { withinBudget } from "./budget";

/** Work that resolves after `ms`, or rejects as cancelled when its signal aborts (as a runtime call does). */
const slow = (ms: number, value: string, seen: { signal?: AbortSignal } = {}) => (signal: AbortSignal) =>
  new Promise<string>((resolve, reject) => {
    seen.signal = signal;
    // As a runtime call does: a signal already cancelled rejects at once.
    if (signal.aborted) return reject(new Error("cancelled"));
    const t = setTimeout(() => resolve(value), ms);
    signal.addEventListener("abort", () => (clearTimeout(t), reject(new Error("cancelled"))), { once: true });
  });

afterEach(() => vi.useRealTimers());

describe("withinBudget", () => {
  it("returns the work's answer when it is in time, and cancels nothing", async () => {
    vi.useFakeTimers();
    const seen: { signal?: AbortSignal } = {};
    const p = withinBudget(1_000, undefined, slow(100, "ok", seen));
    await vi.advanceTimersByTimeAsync(100);
    await expect(p).resolves.toBe("ok");
    expect(seen.signal!.aborted).toBe(false);
  });

  it("returns null when the budget runs out first, and cancels the work's own requests", async () => {
    vi.useFakeTimers();
    const seen: { signal?: AbortSignal } = {};
    const p = withinBudget(1_000, undefined, slow(5_000, "late", seen));
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(p).resolves.toBeNull();
    expect(seen.signal!.aborted).toBe(true);
  });

  it("the caller's cancellation cancels the work and reaches the caller", async () => {
    vi.useFakeTimers();
    const caller = new AbortController();
    const seen: { signal?: AbortSignal } = {};
    const p = withinBudget(10_000, caller.signal, slow(5_000, "late", seen));
    caller.abort();
    await expect(p).rejects.toThrow("cancelled");
    expect(seen.signal!.aborted).toBe(true);
  });

  it("an already-cancelled caller cancels the work at once", async () => {
    const caller = new AbortController();
    caller.abort();
    const seen: { signal?: AbortSignal } = {};
    await expect(withinBudget(10_000, caller.signal, slow(5_000, "late", seen))).rejects.toThrow("cancelled");
    expect(seen.signal!.aborted).toBe(true);
  });

  it("a failure of the work reaches the caller", async () => {
    await expect(withinBudget(1_000, undefined, () => Promise.reject(new Error("bad reply")))).rejects.toThrow("bad reply");
  });
});
