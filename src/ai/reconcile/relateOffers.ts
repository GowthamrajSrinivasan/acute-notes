/**
 * #20 Phase A (`.ai/docs/update-engine/relate-offers-proposal-2026-11-29.md`, intelligent-update-engine-plan §19.9): an AI check
 * on "Update this too" offers. Impact discovery (`impact.ts`, by shared words; `impactMeaning.ts`, by the local model) can't tell
 * two claims apart that differ only in their subject — "Timeouts happen five times" beside "Retries happen five times" — so such
 * a card is offered the edit, and accepting it writes something false.
 *
 * One small call (`relate_offers`, the decision model first) reads each offer's changed fact (before → after) and the other
 * card's sentence, and answers per offer: `same` (the same fact, the change applies), `different` (another subject or another
 * attribute, even with the same words and number) or `unsure`. **It can only drop an offer** (`different`); `same` and `unsure`
 * keep it, it never adds one and never edits content. A dropped offer's card is **listed as related** with the AI's reason, so a
 * wrong call (a weak model calling a true restatement "different") stays in sight. Up to `RELATE_BATCH` offers per call, at most
 * `MAX_RELATE` checked per update, within `RELATE_BUDGET_MS`: a failure, a time-out or an unreadable answer keeps every offer.
 *
 * Measured (paid, 2026-11-29, the final prompt; DEV 42 pairs, HELD 24 fixed in the proposal): `gemini-2.5-flash` 42/42 and
 * 24/24 at ~2.8 s a call; `gpt-oss-120b` 42/42 and 24/24 at ~30 s (past the budget: no effect); `gemini-2.5-flash-lite` 42/42
 * on DEV but 3 of 12 true restatements called "different" on HELD — why a dropped offer is listed, not hidden.
 */
import { z } from "zod";
import { AIError } from "@/ai/errors";
import type { AIRuntime } from "@/ai/runtime";
import { getTaskRegistry, type TaskDefinition, type TaskRegistry } from "@/ai/tasks";
import { MAX_IMPACT, type CardScan } from "./impact";

export type Relation = "same" | "different" | "unsure";

/** Offers per call. */
export const RELATE_BATCH = 10;
/** Offers checked per update, best word overlap first (the review shows at most `MAX_IMPACT`). */
export const MAX_RELATE = MAX_IMPACT;
/** The check gives up after this long and every offer stands. */
export const RELATE_BUDGET_MS = 20_000;

export const relateInput = z.object({
  items: z
    .array(z.object({ id: z.string().min(1), before: z.string().min(1).max(600), after: z.string().min(1).max(600), sentence: z.string().min(1).max(600) }))
    .min(1)
    .max(RELATE_BATCH),
});
export type RelateInput = z.infer<typeof relateInput>;
export const relateEnvelope = z.looseObject({ relations: z.array(z.unknown()) });

export const relateOffersTask: TaskDefinition<RelateInput, unknown> = {
  task: "relate_offers",
  inputSchema: relateInput,
  outputSchema: relateEnvelope,
  buildPrompt: ({ input, repairFeedback }) => {
    const items = input.items.map((it) => `${it.id}\n  The fact was: ${it.before}\n  It is now: ${it.after}\n  The other card says: ${it.sentence}`).join("\n\n");
    const prompt =
      `A fact in a user's notes has changed. Other cards in the notes share words with the fact as it was, so each was offered the same change. ` +
      `Each of those cards still says the old value: that is expected, and it is never a reason to answer "different". ` +
      `For each one, decide only whether the card's sentence is about the same thing as the fact as it was — the same subject, and the same attribute of it — so that the same change is right for it:\n\n` +
      `- "same": it states the fact as it was, in any words. The change applies to it.\n` +
      `- "different": it is about something else, even if it shares words or the number. A different subject: another component, team, product, plan, document, person or event ` +
      `(“The red team has four members” and “The blue team has four members” are different). Or a different attribute of the same subject: how long rather than how often, ` +
      `a limit rather than a count, a start rather than an end. The change would make it wrong.\n` +
      `- "unsure": you can't tell from the sentence.\n\n` +
      `Give "subject": what the card's sentence is about, in a few words.\n\n` +
      `Reply with JSON only, exactly this shape:\n{"relations":[{"id":"o1","relation":"same","subject":"red team size"},{"id":"o2","relation":"different","subject":"blue team size"}]}\n\n` +
      items;
    return {
      systemPrompt: "You are a careful editor keeping a user's notes correct. You only judge whether two sentences state the same fact; you never invent ids.",
      prompt: repairFeedback ? `${prompt}\n\n${repairFeedback}` : prompt,
    };
  },
  // A closed judgement per offer: the decision model answers it first.
  policy: { preferDecisionModel: true },
  timeoutMs: 60_000,
};

export function registerRelateOffersTask(registry: TaskRegistry): void {
  if (!registry.has(relateOffersTask.task)) registry.register(relateOffersTask as TaskDefinition<never, unknown>);
}
registerRelateOffersTask(getTaskRegistry());

/** The answer per known id; an unknown id is ignored, an unreadable relation is `unsure`. */
export function relationsOf(data: unknown, input: RelateInput): Map<string, { relation: Relation; subject: string }> {
  const out = new Map<string, { relation: Relation; subject: string }>();
  const known = new Set(input.items.map((i) => i.id));
  const list = (data as { relations?: unknown } | null)?.relations;
  if (!Array.isArray(list)) return out;
  for (const r of list as { id?: unknown; relation?: unknown; subject?: unknown }[]) {
    if (typeof r?.id !== "string" || !known.has(r.id) || out.has(r.id)) continue;
    const relation: Relation = r.relation === "same" || r.relation === "different" ? r.relation : "unsure";
    out.set(r.id, { relation, subject: typeof r.subject === "string" ? r.subject.slice(0, 120) : "" });
  }
  return out;
}

export interface RelateOutcome {
  cards: CardScan[];
  /** Offers the model answered (any relation). */
  checked: number;
  /** Offers it dropped (`different`). */
  dropped: number;
  /** The check didn't answer (failed, timed out, unreadable): every offer kept. */
  failed: boolean;
}

/**
 * The relate check on a scan's cards (see module doc): each card's offers (its restatements) judged, `different` ones dropped.
 * Locked cards are left as they are (never offered). New card objects; `cards` is left as it was, for the fallback.
 */
export async function checkByRelate(
  cards: readonly CardScan[],
  runtime: AIRuntime,
  options: { signal?: AbortSignal; budgetMs?: number } = {},
): Promise<RelateOutcome> {
  const pairs = cards
    .flatMap((card, c) => (card.locked ? [] : card.restates.map((r, k) => ({ c, k, r }))))
    .sort((a, b) => b.r.overlap - a.r.overlap)
    .slice(0, MAX_RELATE)
    .map((p, i) => ({ ...p, id: `o${i + 1}` }));
  const unchanged: RelateOutcome = { cards: [...cards], checked: 0, dropped: 0, failed: false };
  if (!pairs.length) return unchanged;
  const batches: RelateInput[] = [];
  for (let i = 0; i < pairs.length; i += RELATE_BATCH) {
    batches.push({ items: pairs.slice(i, i + RELATE_BATCH).map((p) => ({ id: p.id, before: clip(p.r.claim.before), after: clip(p.r.claim.after), sentence: clip(p.r.sentence) })) });
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), options.budgetMs ?? RELATE_BUDGET_MS)));
  let answers: Map<string, { relation: Relation; subject: string }>;
  try {
    const replies = await Promise.race([Promise.all(batches.map((b) => runtime.run<RelateInput, unknown>("relate_offers", b, { signal: options.signal }).then((r) => relationsOf(r.data, b)))), timeout]);
    if (!replies) {
      console.warn("[acute-notes] Offer check: the model took too long; every offer stands");
      return { ...unchanged, failed: true };
    }
    answers = new Map(replies.flatMap((m) => [...m]));
  } catch (err) {
    if (options.signal?.aborted || (err instanceof AIError && err.kind === "cancelled")) throw err;
    console.warn("[acute-notes] Offer check failed; every offer stands", err);
    return { ...unchanged, failed: true };
  } finally {
    clearTimeout(timer);
  }
  const dropped = new Map(pairs.flatMap((p) => (answers.get(p.id)?.relation === "different" ? [[`${p.c}:${p.k}`, answers.get(p.id)!.subject] as const] : [])));
  return {
    cards: cards.map((card, c) => {
      const out = card.restates.flatMap((r, k) => (dropped.has(`${c}:${k}`) ? [{ r, subject: dropped.get(`${c}:${k}`)! }] : []));
      if (!out.length) return card;
      // A dropped offer stays in sight: the card is listed as related, with the AI's reason, so a wrong call costs a look, never a lost update.
      const listed = out.map(({ r, subject }) => ({ reason: `AI says it is about ${subject ? quote(subject) : "something else"}, not ${quote(r.claim.before)} — not offered; check it`, score: r.overlap, claim: r.claim, sentence: r.sentence }));
      return { ...card, restates: card.restates.filter((_r, k) => !dropped.has(`${c}:${k}`)), related: [...listed, ...card.related] };
    }),
    checked: pairs.filter((p) => answers.has(p.id)).length,
    dropped: dropped.size,
    failed: false,
  };
}

/** The review's notice for a check that left cards out; null when it left none out. */
export function relateNotice(outcome: Pick<RelateOutcome, "checked" | "dropped">): string | null {
  if (!outcome.dropped) return null;
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  return `AI checked ${n(outcome.checked, "card", "cards")} elsewhere: ${n(outcome.dropped, "is", "are")} about something else, so ${outcome.dropped === 1 ? "it isn't offered (it's listed as related)" : "they aren't offered (they're listed as related)"}.`;
}

const clip = (s: string, n = 600) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const quote = (s: string) => `“${clip(s.replace(/\s+/g, " ").trim(), 60)}”`;
