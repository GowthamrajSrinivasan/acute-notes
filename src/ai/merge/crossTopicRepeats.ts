/**
 * #20 Phase B2 (`.ai/docs/update-engine/merge-duplicates-proposal-2026-11-29.md`): a reworded repeat filed under another topic.
 * `match_statements` compares a part only with the topic it was filed under, and the word-for-word filter (`compose.ts` `repeatOf`)
 * needs 85 % of the words, so "Each workspace lives in the browser's IndexedDB" filed under "AI access" is filed again although
 * "Storage" already says "Every workspace is stored in IndexedDB on the user's device".
 *
 * For each statement a merge is about to file as new, up to `MAX_CANDIDATES` statements under **other** topics that share at least
 * a third of its words are candidates (free). One small call (`find_repeats`, the decision model first) asks which candidate, if
 * any, already says the statement — the same fact with the same value, in any words. **It can only leave a statement out**, and
 * only under the B1 guard (`guarded`: no new number, negation, identifier or name), so new information is never lost to a wrong
 * answer. Up to `FIND_BATCH` statements per call, at most `MAX_FIND` per merge, within `FIND_BUDGET_MS`; any failure files
 * everything, as before.
 */
import { z } from "zod";
import { AIError } from "@/ai/errors";
import { wordOverlap } from "@/ai/fidelity/sourceUnits";
import type { AIRuntime } from "@/ai/runtime";
import { getTaskRegistry, type TaskDefinition, type TaskRegistry } from "@/ai/tasks";
import { guarded } from "./statementMatch";

export const FIND_BATCH = 10;
export const MAX_FIND = 20;
export const FIND_BUDGET_MS = 20_000;
/** A notes statement sharing at least this share of a new statement's words is a candidate (the merge's own "same matter" bar). */
export const CANDIDATE_OVERLAP = 0.34;
export const MAX_CANDIDATES = 3;

export const findRepeatsInput = z.object({
  items: z
    .array(z.object({ id: z.string().min(1), statement: z.string().min(1).max(600), candidates: z.array(z.object({ id: z.string().min(1), text: z.string().min(1).max(600) })).min(1).max(MAX_CANDIDATES) }))
    .min(1)
    .max(FIND_BATCH),
});
export type FindRepeatsInput = z.infer<typeof findRepeatsInput>;
export const findRepeatsEnvelope = z.looseObject({ repeats: z.array(z.unknown()) });

export const findRepeatsTask: TaskDefinition<FindRepeatsInput, unknown> = {
  task: "find_repeats",
  inputSchema: findRepeatsInput,
  outputSchema: findRepeatsEnvelope,
  buildPrompt: ({ input, repairFeedback }) => {
    const items = input.items.map((it) => `${it.id}\n  New: ${it.statement}\n${it.candidates.map((c) => `  ${c.id}: ${c.text}`).join("\n")}`).join("\n\n");
    const prompt =
      `New content is being merged into a user's notes. Each new statement below is about to be filed, and the notes already hold statements that share words with it. ` +
      `For each new statement, decide whether one of the listed notes statements already says it — the same fact, with the same value, in any words — so that filing it would only repeat the notes:\n\n` +
      `- Answer that statement's id when it says the same thing. Different words, word order or tone don't matter.\n` +
      `- Every part of the new statement must already be said. When it says what a notes statement says and more — an added clause, who it applies to or ` +
      `who receives it, a warning, a time, a condition or exception, a further detail — answer "none": filing it is how the notes learn the rest.\n` +
      `- Answer "none" too when it differs in any way: another value, number or name, a wider or narrower scope (a part of the thing, or a different kind ` +
      `of it), or another subject. When in doubt, answer "none": a repeat left in costs little, new information left out is lost.\n\n` +
      `Reply with JSON only, exactly this shape:\n{"repeats":[{"id":"n1","repeats":"c2"},{"id":"n2","repeats":"none"}]}\n\n` +
      items;
    return {
      systemPrompt: "You are a careful editor merging new content into a user's notes. You only judge whether a statement is already said; you never invent ids.",
      prompt: repairFeedback ? `${prompt}\n\n${repairFeedback}` : prompt,
    };
  },
  policy: { preferDecisionModel: true },
  timeoutMs: 60_000,
};

export function registerFindRepeatsTask(registry: TaskRegistry): void {
  if (!registry.has(findRepeatsTask.task)) registry.register(findRepeatsTask as TaskDefinition<never, unknown>);
}
registerFindRepeatsTask(getTaskRegistry());

/** The notes statements under other topics most like `statement` (at least `CANDIDATE_OVERLAP` of its words), best first. */
export function candidatesFor(statement: string, others: readonly string[]): string[] {
  return others
    .map((text) => ({ text, overlap: wordOverlap(text, statement) }))
    .filter((c) => c.overlap >= CANDIDATE_OVERLAP && c.text.trim() !== statement.trim())
    .sort((a, b) => b.overlap - a.overlap)
    .slice(0, MAX_CANDIDATES)
    .map((c) => c.text);
}

/** The answer per known id: the candidate's text, or null for "none" (an unknown id or candidate is "none"). */
export function repeatsOf(data: unknown, input: FindRepeatsInput): Map<string, string | null> {
  const out = new Map<string, string | null>();
  const items = new Map(input.items.map((i) => [i.id, i] as const));
  const list = (data as { repeats?: unknown } | null)?.repeats;
  if (!Array.isArray(list)) return out;
  for (const r of list as { id?: unknown; repeats?: unknown }[]) {
    const item = typeof r?.id === "string" ? items.get(r.id) : undefined;
    if (!item || out.has(item.id)) continue;
    out.set(item.id, item.candidates.find((c) => c.id === r.repeats)?.text ?? null);
  }
  return out;
}

export interface RepeatCheck {
  /** The part it is filed with. */
  key: string;
  statement: string;
  /** Notes statements under other topics (`candidatesFor`). */
  candidates: string[];
}

export interface CrossTopicOutcome {
  /** Per part, the statements left out and the notes statement each repeats. */
  repeats: Map<string, { statement: string; target: string }[]>;
  checked: number;
  failed: boolean;
}

/** The call on `checks` (see module doc): each statement a candidate repeats, under the guard. */
export async function findCrossTopicRepeats(runtime: AIRuntime, checks: readonly RepeatCheck[], options: { signal?: AbortSignal; budgetMs?: number } = {}): Promise<CrossTopicOutcome> {
  const todo = checks.filter((c) => c.candidates.length).slice(0, MAX_FIND);
  const none: CrossTopicOutcome = { repeats: new Map(), checked: 0, failed: false };
  if (!todo.length) return none;
  const batches: { input: FindRepeatsInput; checks: RepeatCheck[] }[] = [];
  for (let i = 0; i < todo.length; i += FIND_BATCH) {
    const slice = todo.slice(i, i + FIND_BATCH);
    batches.push({ checks: slice, input: { items: slice.map((c, k) => ({ id: `n${k + 1}`, statement: clip(c.statement), candidates: c.candidates.slice(0, MAX_CANDIDATES).map((text, j) => ({ id: `c${j + 1}`, text: clip(text) })) })) } });
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), options.budgetMs ?? FIND_BUDGET_MS)));
  try {
    const answers = await Promise.race([Promise.all(batches.map((b) => runtime.run<FindRepeatsInput, unknown>("find_repeats", b.input, { signal: options.signal }).then((r) => repeatsOf(r.data, b.input)))), timeout]);
    if (!answers) {
      console.warn("[acute-notes] Merge: the cross-topic repeat check took too long; everything is filed");
      return { ...none, failed: true };
    }
    const out = new Map<string, { statement: string; target: string }[]>();
    let checked = 0;
    batches.forEach((b, i) =>
      b.input.items.forEach((item, k) => {
        if (!answers[i]!.has(item.id)) return;
        checked++;
        const target = answers[i]!.get(item.id);
        const check = b.checks[k]!;
        // The B1 guard: a "repeat" that would lose a number, a negation, an identifier or a name is filed anyway.
        if (!target || guarded({ statement: check.statement, action: "repeats", target }).action !== "repeats") return;
        out.set(check.key, [...(out.get(check.key) ?? []), { statement: check.statement, target }]);
      }),
    );
    return { repeats: out, checked, failed: false };
  } catch (err) {
    if (options.signal?.aborted || (err instanceof AIError && err.kind === "cancelled")) throw err;
    console.warn("[acute-notes] Merge: the cross-topic repeat check failed; everything is filed", err);
    return { ...none, failed: true };
  } finally {
    clearTimeout(timer);
  }
}

/** The review's notice for statements left out as repeats of another topic; null when none. */
export function crossTopicNotice(count: number): string | null {
  if (!count) return null;
  return `AI found ${count} new ${count === 1 ? "statement" : "statements"} your notes already say under another topic, so ${count === 1 ? "it was" : "they were"} left out.`;
}

const clip = (s: string) => (s.length > 600 ? `${s.slice(0, 599)}…` : s);
