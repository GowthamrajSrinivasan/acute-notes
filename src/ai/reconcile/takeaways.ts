/**
 * U8 (intelligent-update-engine-plan §19.8): a section's **takeaway** — the model's one-line reading of the section, shown
 * under its title and over its frame when zoomed out (Wave B, D) — follows the section when an update changes a fact it
 * states. Before this, an update kept every takeaway word for word (`regroupSections`), so after "five" became "three" the
 * section still read "…burst protection, 5 retries, 10-second timeout." (the U7 live run, 2026-11-28).
 *
 * Two steps:
 * - **which takeaway** (`sectionTakeaway`, used by the update): the reply's fresh one replaces the previous one only when the
 *   previous one is stale — it states a number or a word the section no longer says. Otherwise the previous one stays, so a
 *   model rewording it on every regeneration never shows up as a change. A stale one whose reply brought none is asked for
 *   with one small call (an update's prompt doesn't ask for a takeaway); that is the only model call U8 adds. A section that
 *   had none gets none (there is no place for it on the canvas).
 * - **on the canvas** (`withTakeaways`, used by the ingest service, which has the scene): the takeaway's line under the
 *   section title is a keyless block the update can't see, so it is found in the section's frame by its text and updated
 *   (`update_block`, only while it still reads the old takeaway — a line the user edited is left alone), and the frame's
 *   zoomed-out overview gets the new one (`update_frame` with `overview`).
 */
import type { ChangeSet, ProposedChange } from "@/ai/changes/changeSet";
import { blockPlainText } from "@/ai/changes/claimPatch";
import { takeawayOf } from "@/ai/fidelity/analysisCheck";
import { significant } from "@/ai/fidelity/information";
import { quantitiesOf } from "@/ai/fidelity/quantities";
import type { AIRuntime } from "@/ai/runtime";
import { nodeSummaries, type AnalysisPatchInput } from "@/ai/visualize/analysisPatch";
import { isFatalAIError } from "@/ai/visualize/outlined";
import type { SceneElement } from "@/domain/canvas/adapter";
import { reconciliationOf } from "@/domain/provenance";
import type { DocumentRecord } from "@/domain/types";
import { fingerprintOf, labelsByContainer, objectContent } from "./objects";

const numbersOf = (text: string): number[] => quantitiesOf(text).flatMap((q) => [q.rawLow, q.rawHigh]);

/**
 * Whether `takeaway` states something the section said `before` and no longer says `after`: a number (as written, so "five"
 * and "5" are one) or a significant word. Generous on purpose: a takeaway wrongly called stale is replaced by the model's
 * fresh reading of the new text, which is never wrong; one wrongly kept says what the notes no longer do.
 */
export function staleTakeaway(takeaway: string, before: string, after: string): boolean {
  const now = new Set(numbersOf(after));
  const goneNumbers = new Set(numbersOf(before).filter((n) => !now.has(n)));
  if (numbersOf(takeaway).some((n) => goneNumbers.has(n))) return true;
  const nowWords = new Set(significant(after));
  const goneWords = new Set(significant(before).filter((w) => !nowWords.has(w) && !/\d/.test(w)));
  return significant(takeaway).some((w) => goneWords.has(w));
}

/** The takeaway a regenerated section keeps: the fresh one when the previous one is stale, else the previous one. */
export function nextTakeaway(previous: string | undefined, fresh: string | null | undefined, before: string, after: string): string | undefined {
  if (!previous || !fresh || fresh === previous) return previous;
  return staleTakeaway(previous, before, after) ? fresh : previous;
}

/**
 * `nextTakeaway` for a regenerated section, given its reply. An update's own prompt re-plans the section without asking for a
 * takeaway (`analysed` is false with a current representation), so a reply often has none (the U8 live run, 2026-11-29: the
 * takeaway kept "five" after the notes said three). Only then, and only when the previous takeaway is stale, the analysis
 * check's small call (`generate_section_analysis`, "a takeaway") asks for one from the section's text. A failed call keeps
 * the previous one; fatal errors (no provider, aborted) propagate.
 */
export async function sectionTakeaway(
  runtime: AIRuntime,
  section: { label: string; kind: string },
  previous: string | undefined,
  reply: unknown,
  before: string,
  after: string,
  options: { signal?: AbortSignal; distil?: boolean } = {},
): Promise<string | undefined> {
  if (!previous) return previous;
  const fresh = takeawayOf(reply);
  if (fresh) return nextTakeaway(previous, fresh, before, after);
  if (!after.trim() || !staleTakeaway(previous, before, after)) return previous;
  try {
    const input: AnalysisPatchInput = {
      label: section.label,
      kind: section.kind,
      text: after,
      missing: ["a takeaway"],
      nodes: nodeSummaries(reply),
      ...(options.distil ? { noteModel: "distil" as const } : {}),
    };
    const r = await runtime.run<AnalysisPatchInput, unknown>("generate_section_analysis", input, { signal: options.signal });
    return takeawayOf({ metadata: { takeaway: (r.data as { takeaway?: unknown } | null)?.takeaway } }) ?? previous;
  } catch (err) {
    if (isFatalAIError(err)) throw err;
    console.warn(`[acute-notes] Update: section "${section.label}"'s takeaway couldn't be redone (${err instanceof Error ? err.message : String(err)}); it keeps the one it had`);
    return previous;
  }
}

/** Each section's takeaway in a stored (grouped) plan, by its group's stable key. */
export function takeawaysOf(plan: unknown): Map<string, { label: string; takeaway: string }> {
  const out = new Map<string, { label: string; takeaway: string }>();
  const nodes = (plan as { nodes?: unknown } | null)?.nodes;
  if (!Array.isArray(nodes)) return out;
  for (const n of nodes as { type?: unknown; stableKey?: unknown; content?: { label?: unknown; takeaway?: unknown } }[]) {
    if (n?.type !== "group" || typeof n.stableKey !== "string" || typeof n.content?.takeaway !== "string") continue;
    out.set(n.stableKey, { label: typeof n.content.label === "string" ? n.content.label : "", takeaway: n.content.takeaway });
  }
  return out;
}

export interface TakeawayScene {
  elements: readonly SceneElement[];
  getDocument: (id: string) => DocumentRecord | null | undefined;
}

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * The set with the canvas side of each changed takeaway (see module doc): the line under the section's title and the
 * frame's overview. `previousPlan`: the plan the source's current version stored. A takeaway whose line or frame isn't
 * found changes nothing on the canvas (the next version's plan still has it).
 */
export function withTakeaways(set: ChangeSet, previousPlan: unknown, scene: TakeawayScene): ChangeSet {
  const sourceId = set.contentSource?.sourceId;
  if (!sourceId) return set;
  const before = takeawaysOf(previousPlan);
  const after = takeawaysOf(set.contentSource!.plan);
  const changed = [...after].flatMap(([key, now]) => {
    const was = before.get(key);
    return was && tidy(was.takeaway) !== tidy(now.takeaway) ? [{ key, was: was.takeaway, now: now.takeaway, label: now.label }] : [];
  });
  if (!changed.length) return set;

  const live = scene.elements.filter((e) => !e.isDeleted);
  const labels = labelsByContainer(live);
  const touched = new Set(set.changes.flatMap((c) => ("target" in c ? [c.target] : [])));
  const changes = [...set.changes];
  for (const t of changed) {
    // The section's title carries its group's key; its frame holds the takeaway's line.
    const title = live.find((el) => {
      const link = reconciliationOf(el, scene.getDocument);
      return link?.contentSourceId === sourceId && link.stableNodeKey === t.key;
    });
    const frame = title?.frameId ? live.find((el) => el.id === title.frameId && el.type === "frame") : undefined;
    if (!frame) continue;
    for (const el of live) {
      if (el.frameId !== frame.id || touched.has(el.id) || reconciliationOf(el, scene.getDocument)?.stableNodeKey) continue;
      const content = objectContent(el, labels, scene.getDocument);
      if (content?.kind !== "block" || content.content.length !== 1) continue;
      const block = content.content[0]!;
      if (tidy(blockPlainText(block) ?? "") !== tidy(t.was)) continue;
      changes.push({ kind: "update_block", target: el.id, content: [{ ...block, content: t.now }], expectedFingerprint: fingerprintOf(content) } as ProposedChange);
      touched.add(el.id);
      break;
    }
    const overview = (frame.customData as { acuteOverview?: { title?: unknown } } | undefined)?.acuteOverview;
    const next = { title: typeof overview?.title === "string" && overview.title ? overview.title : t.label, takeaway: t.now };
    const at = changes.findIndex((c) => c.kind === "update_frame" && c.target === frame.id);
    if (at >= 0) changes[at] = { ...(changes[at] as Extract<ProposedChange, { kind: "update_frame" }>), overview: next };
    else if (overview) changes.push({ kind: "update_frame", target: frame.id, add: [], section: t.label, overview: next });
  }
  return changes.length === set.changes.length && changes.every((c, i) => c === set.changes[i]) ? set : { ...set, changes };
}
