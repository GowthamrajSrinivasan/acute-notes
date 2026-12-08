/**
 * #20, the "unclear change" step (5e's UNCLEAR refinement, intelligent-update-engine-plan §13.6, §19.13). When the source's card
 * says a fact in its own words — the model's, in distil notes ("The gateway retries requests exactly five times.") — and the source
 * changes it ("Retries happen five times." → "three times."), the wording rules can't place the change ("too little of the claim is
 * kept to tell what changed") and the update escalates it: "needs your input", Keep mine / Apply update, where "Apply update" swaps
 * the card's whole wording for the new one.
 *
 * One small call (`relate_change`, the decision model first) reads each such card sentence and the new sentence and answers the
 * **smallest edit to the card's own words** that makes it say the new fact: the exact words to replace (copied from the card) and
 * what replaces them, or none. An edit is kept only when every word it replaces is found **exactly once** in the card and it is
 * small (never a rewrite); the escalation **stays the user's decision**, but its proposed version becomes the card with that small
 * edit — its own wording kept — instead of the source's new wording (on HELD, 1 of 12 small edits still dropped words the card
 * needed, so it is never applied by "Accept all"). Anything else leaves the escalation as it was: a contradiction is never
 * touched, a failure or a time-out changes nothing. Only for notes made with AI.
 */
import { z } from "zod";
import { applyClaimEdits, blockPlainText, type ClaimEdit } from "@/ai/changes/claimPatch";
import type { ChangeSet, ConflictItem, ProposedChange } from "@/ai/changes/changeSet";
import { AIError } from "@/ai/errors";
import type { AIRuntime } from "@/ai/runtime";
import { getTaskRegistry, type TaskDefinition, type TaskRegistry } from "@/ai/tasks";
import type { SceneElement } from "@/domain/canvas/adapter";
import type { DocumentRecord } from "@/domain/types";
import { wholeWordIndexes } from "./impact";
import { fingerprintOf, labelsByContainer, objectContent } from "./objects";

export const CHANGE_BATCH = 10;
export const CHANGE_BUDGET_MS = 20_000;
const MAX_EDITS = 3;
/** An edit replaces a short phrase: at most this many words, and never more than half of the card sentence's words in all. */
const MAX_FIND_WORDS = 6;
const wordCount = (s: string) => (s.match(/[\p{L}\p{N}]+/gu) ?? []).length;

export const relateChangeInput = z.object({
  items: z.array(z.object({ id: z.string().min(1), card: z.string().min(1).max(600), now: z.string().min(1).max(600) })).min(1).max(CHANGE_BATCH),
});
export type RelateChangeInput = z.infer<typeof relateChangeInput>;
export const relateChangeEnvelope = z.looseObject({ changes: z.array(z.unknown()) });

export const relateChangeTask: TaskDefinition<RelateChangeInput, unknown> = {
  task: "relate_change",
  inputSchema: relateChangeInput,
  outputSchema: relateChangeEnvelope,
  buildPrompt: ({ input, repairFeedback }) => {
    const items = input.items.map((it) => `${it.id}\n  The card says: ${it.card}\n  The source now says: ${it.now}`).join("\n\n");
    const prompt =
      `A user's notes were made from a source, in the notes' own words. The source has changed. For each card sentence below, give the smallest edit to the card's ` +
      `own words that makes it say what the source now says — keep everything else, including its wording:\n\n` +
      `- When both are about the same thing and the source now gives a different value, time, amount, name or limit, replace the card's value with the new one ` +
      `(written the card's way: "two-week" → "30-day", "one business day" → "four hours").\n` +
      `- Each edit: "find" — a short phrase of 1 to ${MAX_FIND_WORDS} words copied exactly from the card sentence, never the whole sentence — and "replace", what goes in its place.\n` +
      `- At most ${MAX_EDITS} edits per card. Change only what the source changed, never the card's own way of saying it.\n` +
      `- No edits ([]) when the source sentence is about a different subject (another component, store, team or product than the card's), or when the card already says it.\n\n` +
      `Reply with JSON only, exactly this shape:\n{"changes":[{"id":"u1","edits":[{"find":"five","replace":"three"}]},{"id":"u2","edits":[]}]}\n\n` +
      items;
    return {
      systemPrompt: "You are a careful editor keeping a user's notes up to date in their own wording. You change only what the source changed; you never invent ids.",
      prompt: repairFeedback ? `${prompt}\n\n${repairFeedback}` : prompt,
    };
  },
  policy: { preferDecisionModel: true },
  timeoutMs: 60_000,
};

export function registerRelateChangeTask(registry: TaskRegistry): void {
  if (!registry.has(relateChangeTask.task)) registry.register(relateChangeTask as TaskDefinition<never, unknown>);
}
registerRelateChangeTask(getTaskRegistry());

/** The edits per known id (an unknown id is ignored; an unreadable edit list is none). */
export function editsOf(data: unknown, input: RelateChangeInput): Map<string, { find: string; replace: string }[]> {
  const out = new Map<string, { find: string; replace: string }[]>();
  const known = new Set(input.items.map((i) => i.id));
  const list = (data as { changes?: unknown } | null)?.changes;
  if (!Array.isArray(list)) return out;
  for (const r of list as { id?: unknown; edits?: unknown }[]) {
    if (typeof r?.id !== "string" || !known.has(r.id) || out.has(r.id)) continue;
    const edits = Array.isArray(r.edits) ? (r.edits as { find?: unknown; replace?: unknown }[]).filter((e) => typeof e?.find === "string" && e.find.trim() && typeof e.replace === "string") : [];
    out.set(r.id, edits.slice(0, MAX_EDITS).map((e) => ({ find: e.find as string, replace: e.replace as string })));
  }
  return out;
}

/** The card sentence and the new sentence an escalation names (`claimPlanner.ts`: “before” → “after” (why)); null when it names none. */
export function escalatedPair(detail: string): { card: string; now: string } | null {
  const m = /^“([\s\S]+?)” → “([\s\S]+?)”/.exec(detail);
  return m ? { card: m[1]!, now: m[2]! } : null;
}

/**
 * The card's patch for `edits` (see module doc): each `find` exactly once, as whole words, in exactly one block; null otherwise
 * (or when the patch doesn't apply).
 */
export function patchFor(target: string, content: NonNullable<ReturnType<typeof objectContent>>, edits: readonly { find: string; replace: string }[]): Extract<ProposedChange, { kind: "patch_block" }> | null {
  if (content.kind === "shape" || !edits.length) return null;
  // A small edit, never a rewrite: a model that "edits" by replacing the whole sentence would swap the card's wording for the source's.
  const cardWords = wordCount(content.content.map((b) => blockPlainText(b) ?? "").join(" "));
  if (edits.some((e) => wordCount(e.find) > MAX_FIND_WORDS) || edits.reduce((n, e) => n + wordCount(e.find), 0) * 2 > cardWords) return null;
  const claimEdits: ClaimEdit[] = [];
  for (const e of edits) {
    const where = content.content.flatMap((b, blockIndex) => {
      const text = blockPlainText(b);
      return text ? wholeWordIndexes(text, e.find).map((start) => ({ blockIndex, start, id: b.id })) : [];
    });
    if (where.length !== 1) return null;
    const w = where[0]!;
    claimEdits.push({ blockIndex: w.blockIndex, ...(w.id ? { blockId: w.id } : {}), match: { range: { start: w.start, end: w.start + e.find.length }, text: e.find }, replacement: e.replace, intent: "SUPERSEDES" });
  }
  if (!applyClaimEdits(content.content, claimEdits).ok) return null;
  return { kind: "patch_block", target, expectedFingerprint: fingerprintOf(content), edits: claimEdits };
}

export interface UnclearOutcome {
  set: ChangeSet;
  /** Escalations whose proposed version is now the card with a small edit. */
  resolved: number;
  failed: boolean;
}

/** The step on a change set (see module doc): its UNCLEAR escalations, each made a patch where the model's edit is exact. */
export async function resolveUnclear(set: ChangeSet, runtime: AIRuntime, scene: { elements: readonly SceneElement[]; getDocument: (id: string) => DocumentRecord | null | undefined }, options: { signal?: AbortSignal; budgetMs?: number } = {}): Promise<UnclearOutcome> {
  const live = scene.elements.filter((e) => !e.isDeleted);
  const byId = new Map(live.map((e) => [e.id, e] as const));
  const labels = labelsByContainer(live);
  const todo = (set.conflicts ?? []).flatMap((c, i) => {
    if (c.escalation?.intent !== "UNCLEAR" || c.impact || c.changedSinceProposal) return [];
    const pair = escalatedPair(c.escalation.detail);
    const el = byId.get(c.target);
    const content = el ? objectContent(el, labels, scene.getDocument) : null;
    return pair && content && content.kind !== "shape" ? [{ index: i, conflict: c, pair, content }] : [];
  });
  const unchanged: UnclearOutcome = { set, resolved: 0, failed: false };
  if (!todo.length) return unchanged;
  const batches: { input: RelateChangeInput; of: typeof todo }[] = [];
  for (let i = 0; i < todo.length; i += CHANGE_BATCH) {
    const of = todo.slice(i, i + CHANGE_BATCH);
    batches.push({ of, input: { items: of.map((t, k) => ({ id: `u${k + 1}`, card: t.pair.card.slice(0, 600), now: t.pair.now.slice(0, 600) })) } });
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), options.budgetMs ?? CHANGE_BUDGET_MS)));
  try {
    const answers = await Promise.race([Promise.all(batches.map((b) => runtime.run<RelateChangeInput, unknown>("relate_change", b.input, { signal: options.signal }).then((r) => editsOf(r.data, b.input)))), timeout]);
    if (!answers) return { ...unchanged, failed: true };
    const patched = new Map<number, Extract<ProposedChange, { kind: "patch_block" }>>();
    batches.forEach((b, i) =>
      b.of.forEach((t, k) => {
        const edits = answers[i]!.get(`u${k + 1}`) ?? [];
        const patch = patchFor(t.conflict.target, t.content, edits);
        // The source's own card: the patch carries the key (and sources) the escalation's update had, so accepting it moves the
        // card's link to the new version as that update would — never leaving it to look user-edited to the next update.
        const apply = t.conflict.apply as { stableNodeKey?: string; sourceRefs?: unknown };
        if (patch) patched.set(t.index, { ...patch, ...(apply.stableNodeKey ? { stableNodeKey: apply.stableNodeKey } : {}), ...(Array.isArray(apply.sourceRefs) ? { sourceRefs: apply.sourceRefs as never } : {}) });
      }),
    );
    if (!patched.size) return unchanged;
    // Still the user's decision (HELD, gemini-2.5-flash: 1 of 12 small edits dropped words the card needed, "on weekdays"): the
    // escalation's proposed version becomes the card with the small edit — its own wording kept — instead of the source's new wording.
    const conflicts: ConflictItem[] = (set.conflicts ?? []).map((c, i) => {
      const patch = patched.get(i);
      const t = todo.find((x) => x.index === i);
      if (!patch || !t) return c;
      const applied = applyClaimEdits(t.content.content, patch.edits);
      if (!applied.ok) return c;
      const said = patch.edits.map((e) => `“${"text" in e.match ? e.match.text : ""}” → “${e.replacement}”`).join("; ");
      return {
        ...c,
        apply: { kind: "update_block", target: c.target, content: applied.content, ...(patch.stableNodeKey ? { stableNodeKey: patch.stableNodeKey } : {}), ...(patch.sourceRefs ? { sourceRefs: patch.sourceRefs } : {}) },
        escalation: { intent: "UNCLEAR", detail: `AI suggests a small edit in the card's own words: ${said}`.slice(0, 500) },
      } as ConflictItem;
    });
    return { set: { ...set, conflicts }, resolved: patched.size, failed: false };
  } catch (err) {
    if (options.signal?.aborted || (err instanceof AIError && err.kind === "cancelled")) throw err;
    console.warn("[acute-notes] Update: the unclear-change step failed; the escalations stand", err);
    return { ...unchanged, failed: true };
  } finally {
    clearTimeout(timer);
  }
}

/** The review's notice for escalations the step resolved; null when none. */
export function unclearNotice(resolved: number): string | null {
  return resolved ? `AI suggests ${resolved === 1 ? "a small edit in your card's own words for a change" : `small edits in your cards' own words for ${resolved} changes`} the rules couldn't place — check ${resolved === 1 ? "it" : "them"} in the review.` : null;
}
