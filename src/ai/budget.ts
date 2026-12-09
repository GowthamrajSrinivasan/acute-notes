/**
 * A time budget for an optional AI step (an offer check, a repeat check, the unclear-change step): the step's answer, or
 * null when the budget runs out first. When it does, the step's own requests are cancelled, so a call that took too long
 * is not left running and billed (performance audit 2026-12-09: `Promise.race` alone left the losing request running).
 * The caller's `signal` cancels the work as before, and its rejection reaches the caller.
 */
const TIMED_OUT = Symbol("timed out");

export async function withinBudget<T>(budgetMs: number, signal: AbortSignal | undefined, work: (signal: AbortSignal) => Promise<T>): Promise<T | null> {
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal?.reason);
  if (signal?.aborted) controller.abort(signal.reason);
  else signal?.addEventListener("abort", onAbort, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof TIMED_OUT>((resolve) => (timer = setTimeout(() => resolve(TIMED_OUT), budgetMs)));
  const running = work(controller.signal);
  try {
    const result = await Promise.race([running, timeout]);
    if (result !== TIMED_OUT) return result;
    // Out of time: cancel what is still running; its rejection (a cancellation) is expected and handled here.
    running.catch(() => undefined);
    controller.abort(new DOMException("The step's time budget ran out.", "TimeoutError"));
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}
