/**
 * Citation-aware card matching (Fix B, Study Mode's report 2026-11-15; intelligent-update-engine work, integrator lane).
 *
 * The problem: a distil section that "Update from new content" regenerates gets its cards' stable keys by POSITION
 * (`<section> § text#N`, `keys.ts` `ordinalKeyer`), and `classify.ts` matches objects by key. A reply that drops or
 * reorders cards therefore pairs unrelated cards (an analysis card with the "500" fact card) or proposes the wrong
 * removals — and a card's identity is what its Study history hangs on.
 *
 * The rule (per regenerated section, pure, deterministic; no model call):
 *
 * | Old card | Matched to | Otherwise |
 * |---|---|---|
 * | cites units of the previous version (a fact card) | the one new **cited** card citing the units its cites became (lineage `unchanged`/`changed` → the next id): the only candidate, or a strict best by overlap (Jaccard of cites ≥ `MIN_OVERLAP`, no tie). One new card claimed by two old cards → neither | any cite `ambiguous` in the lineage, a tie, two new cards citing the same unit, a shared claim, or no new card citing its units → **kept as it is, flagged** for review (no identity transfer; the new card is added as new). Every cite `removed` → left out, so the removal is **proposed** in review (never silent) |
 * | an analysis card (`origin: "analysis"`, cites nothing) | the new analysis card at the same position **among the section's analysis cards** — never a fact card | more old analysis cards than new: the extra ones are proposed for removal, as today |
 * | a legacy card (cites nothing, or another version's ids) | a new card that also cites nothing, by a strict best word overlap ≥ `MIN_OVERLAP` that is mutual — never a cited card | **kept as it is, flagged** |
 *
 * New cards that match nothing get a key no old card of the section has, so they can never land on an unrelated
 * object by coincidence of position. The section's title keeps its key (a section's identity is its topic id).
 *
 * **Behind `CITATION_MATCH_CONFIG.enabled`, off.** With it off nothing here runs and keys stay positional exactly as before.
 */
import type { ProposedChange } from "@/ai/changes/changeSet";
import type { CardReview, Lineage, LineageEntry, UnitId, UnitSet } from "@/ai/fidelity/contracts";
import { UNIT_SECTION_SUFFIX } from "@/ai/visual-plan/groups";
import type { VisualNode } from "@/ai/visual-plan/types";
import type { ExistingObject } from "./classify";
import { UNIT_SEPARATOR, unitOfKey } from "./keys";

/**
 * The switch (Fix B). Off until regression verification supports activation. A developer setting: `UpdateOptions.citationMatching`
 * overrides it per update, and `__acuteDev.setCitationMatching(on)` flips it for the page (module state: a reload resets it to off).
 */
export const CITATION_MATCH_CONFIG: { enabled: boolean } = { enabled: false };

/** The overlap a strict best (not the only candidate) must reach: half of the two sets' union. */
export const MIN_OVERLAP = 0.5;

export interface OldCard {
  key: string;
  objectId: string;
  /** `AIMetadata.sourceUnits`: previous-version unit ids. */
  cites: readonly UnitId[];
  analysis: boolean;
  /** Title and body, for matching legacy uncited cards only. */
  text: string;
}

export interface NewCard {
  nodeId: string;
  key: string;
  /** Next-version unit ids the reply's card cites. */
  cites: readonly UnitId[];
  analysis: boolean;
  text: string;
}

export type MatchOutcome =
  | { key: string; outcome: "matched"; to: string; by: "citations" | "analysis_position" | "legacy_text" }
  | { key: string; outcome: "removed" }
  | { key: string; outcome: "kept_ambiguous" | "kept_unmatched" | "kept_legacy"; detail: string };

export interface SectionMatch {
  /** New node id → the key it takes: an old card's (identity transferred) or one no old card of the section has. */
  keyOf: Map<string, string>;
  outcomes: MatchOutcome[];
}

export const KEPT_AMBIGUOUS = "the update couldn't tell which regenerated card this card became, so it was kept as it is; check it against the source";
export const KEPT_UNMATCHED = "the regenerated section has no card for the passages this card cites, so it was kept as it is; check whether it is still needed";
export const KEPT_LEGACY = "this card cites no passage and matched no regenerated card, so it was kept as it is; check it against the source";

/** Old unit id → its lineage entry (unchanged, changed, removed), and the old ids some `ambiguous` entry names as a candidate. */
function indexLineage(lineage: Lineage): { byOld: Map<UnitId, LineageEntry>; ambiguous: Set<UnitId> } {
  const byOld = new Map<UnitId, LineageEntry>();
  const ambiguous = new Set<UnitId>();
  for (const e of lineage.entries) {
    if (e.state === "ambiguous") for (const c of e.candidates ?? []) ambiguous.add(c);
    else if (e.from) byOld.set(e.from, e);
  }
  return { byOld, ambiguous };
}

const jaccard = (a: ReadonlySet<string>, b: ReadonlySet<string>) => {
  if (!a.size && !b.size) return 0;
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return n / (a.size + b.size - n);
};

const words = (text: string) => new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));

/** The single best of `scored` (highest first): the only one, or a strict best reaching `MIN_OVERLAP`; null on a tie or too little overlap. */
function strictBest<T>(scored: readonly { item: T; score: number }[], onlyWins: boolean): T | null {
  const sorted = [...scored].sort((a, b) => b.score - a.score);
  if (!sorted.length) return null;
  if (sorted.length === 1) return onlyWins || sorted[0]!.score >= MIN_OVERLAP ? sorted[0]!.item : null;
  return sorted[0]!.score >= MIN_OVERLAP && sorted[0]!.score > sorted[1]!.score ? sorted[0]!.item : null;
}

/** The matching of one regenerated section (see the module comment). `reserved`: every key the section's previous nodes had. */
export function matchSectionCards(input: {
  section: string;
  old: readonly OldCard[];
  fresh: readonly NewCard[];
  previous: UnitSet;
  next: UnitSet;
  lineage: Lineage;
  reserved: readonly string[];
}): SectionMatch {
  const prevIds = new Set(input.previous.units.map((u) => u.id));
  const nextIds = new Set(input.next.units.map((u) => u.id));
  const { byOld, ambiguous } = indexLineage(input.lineage);
  const outcomes: MatchOutcome[] = [];
  const match = new Map<string, string>(); // new node id → old key

  const analysisOld = input.old.filter((o) => o.analysis);
  const legacyOld = input.old.filter((o) => !o.analysis && (!o.cites.length || o.cites.some((c) => !prevIds.has(c))));
  const citedOld = input.old.filter((o) => !o.analysis && !legacyOld.includes(o));
  const analysisNew = input.fresh.filter((n) => n.analysis);
  const citedNew = input.fresh.filter((n) => !n.analysis && n.cites.length > 0);
  const uncitedNew = input.fresh.filter((n) => !n.analysis && !n.cites.length);

  // 1. Cited cards, through the lineage.
  const claims = new Map<string, OldCard[]>(); // new node id → old cards whose best it is
  for (const o of citedOld) {
    if (o.cites.some((c) => ambiguous.has(c))) {
      outcomes.push({ key: o.key, outcome: "kept_ambiguous", detail: KEPT_AMBIGUOUS });
      continue;
    }
    const mapped = new Set<UnitId>();
    for (const c of o.cites) {
      const e = byOld.get(c);
      if (e && (e.state === "unchanged" || e.state === "changed") && e.to && nextIds.has(e.to)) mapped.add(e.to);
    }
    if (!mapped.size) {
      outcomes.push({ key: o.key, outcome: "removed" });
      continue;
    }
    const scored = citedNew.filter((n) => n.cites.some((c) => mapped.has(c))).map((n) => ({ item: n, score: jaccard(new Set(n.cites), mapped) }));
    if (!scored.length) {
      outcomes.push({ key: o.key, outcome: "kept_unmatched", detail: KEPT_UNMATCHED });
      continue;
    }
    const best = strictBest(scored, true);
    if (!best) {
      outcomes.push({ key: o.key, outcome: "kept_ambiguous", detail: KEPT_AMBIGUOUS });
      continue;
    }
    claims.set(best.nodeId, [...(claims.get(best.nodeId) ?? []), o]);
  }
  for (const [nodeId, olds] of claims) {
    if (olds.length > 1) {
      for (const o of olds) outcomes.push({ key: o.key, outcome: "kept_ambiguous", detail: KEPT_AMBIGUOUS });
      continue;
    }
    match.set(nodeId, olds[0]!.key);
    outcomes.push({ key: olds[0]!.key, outcome: "matched", to: nodeId, by: "citations" });
  }

  // 2. Analysis cards: by position among the section's analysis cards, never a fact card.
  analysisOld.forEach((o, i) => {
    const n = analysisNew[i];
    if (n) {
      match.set(n.nodeId, o.key);
      outcomes.push({ key: o.key, outcome: "matched", to: n.nodeId, by: "analysis_position" });
    } else outcomes.push({ key: o.key, outcome: "removed" });
  });

  // 3. Legacy cards (cite nothing): only an uncited new card, by a mutual strict best word overlap.
  const oldWords = new Map(legacyOld.map((o) => [o.key, words(o.text)] as const));
  const newWords = new Map(uncitedNew.map((n) => [n.nodeId, words(n.text)] as const));
  for (const o of legacyOld) {
    const best = strictBest(
      uncitedNew.map((n) => ({ item: n, score: jaccard(oldWords.get(o.key)!, newWords.get(n.nodeId)!) })),
      false,
    );
    const back = best ? strictBest(legacyOld.map((x) => ({ item: x, score: jaccard(oldWords.get(x.key)!, newWords.get(best.nodeId)!) })), false) : null;
    if (best && back === o && !match.has(best.nodeId)) {
      match.set(best.nodeId, o.key);
      outcomes.push({ key: o.key, outcome: "matched", to: best.nodeId, by: "legacy_text" });
    } else outcomes.push({ key: o.key, outcome: "kept_legacy", detail: KEPT_LEGACY });
  }

  // 4. Keys: a matched card takes its old card's; any other keeps its own only if no previous node of the section had it.
  const taken = new Set<string>([...input.reserved, ...match.values()]);
  const next = new Map<string, number>();
  for (const k of taken) {
    const m = /#(\d+)(?: ~\d+)?$/.exec(k);
    const label = labelOf(k);
    if (m) next.set(label, Math.max(next.get(label) ?? 0, Number(m[1]) + 1));
  }
  const keyOf = new Map<string, string>();
  for (const n of input.fresh) {
    const own = match.get(n.nodeId);
    if (own) {
      keyOf.set(n.nodeId, own);
      continue;
    }
    if (!taken.has(n.key)) {
      keyOf.set(n.nodeId, n.key);
      taken.add(n.key);
      continue;
    }
    const label = labelOf(n.key);
    let i = next.get(label) ?? 0;
    let key = `${input.section}${UNIT_SEPARATOR}${label}#${i}`;
    while (taken.has(key)) key = `${input.section}${UNIT_SEPARATOR}${label}#${++i}`;
    next.set(label, i + 1);
    taken.add(key);
    keyOf.set(n.nodeId, key);
  }
  return { keyOf, outcomes };
}

/** The role/type label of a structural key's own part (`text` of `… § text#2`); "card" for a key that has none. */
function labelOf(key: string): string {
  const own = key.slice(key.lastIndexOf(UNIT_SEPARATOR) + UNIT_SEPARATOR.length);
  return /^([a-z]+)#\d+(?: ~\d+)?$/.exec(own)?.[1] ?? "card";
}

/** A card's text for the legacy match: title and body (a page's, a shape's label). */
function nodeText(n: VisualNode): string {
  if (n.type === "text") return `${n.title ?? ""}\n${n.content.markdown}`;
  if (n.type === "page") return `${n.content.title}\n${n.content.markdown}`;
  if (n.type === "shape") return n.content.label ?? "";
  return "";
}

export interface SectionCardsInput {
  key: string;
  /** The section's knowledge from its labelled generation (ids as in `nodes`): per card, what it cites and whether it is analysis. */
  ideas: readonly { id: string; cites: readonly UnitId[]; origin?: "analysis" }[];
}

export interface CardMatchingResult {
  nodes: VisualNode[];
  /** `mark_review` changes for the cards kept unmatched. */
  extra: ProposedChange[];
  /** Per section, what became of each old card. */
  report: { section: string; outcomes: MatchOutcome[] }[];
}

/**
 * Applies the matching to an update's regenerated nodes (`nodes`, as `assemble` merged them): rekeys each section's new
 * cards, puts the cards kept unmatched back into the plan as they were (so `classify.ts` leaves them unchanged), and
 * marks those for review. Sections not in `sections` (and the section titles) are left exactly as they were.
 */
export function applyCardMatching(input: {
  nodes: readonly VisualNode[];
  sections: readonly SectionCardsInput[];
  previousPlan: { nodes: readonly VisualNode[] };
  existing: readonly ExistingObject[];
  previous: UnitSet;
  next: UnitSet;
  lineage: Lineage;
}): CardMatchingResult {
  const objectOf = new Map(input.existing.filter((o) => !o.splitOf).map((o) => [o.stableNodeKey, o] as const));
  const isCard = (n: VisualNode, section: string) => !!n.stableKey && unitOfKey(n.stableKey) === section && !n.stableKey.endsWith(UNIT_SECTION_SUFFIX);
  const rekey = new Map<string, string>();
  const kept: VisualNode[] = [];
  const extra: ProposedChange[] = [];
  const report: CardMatchingResult["report"] = [];
  for (const s of input.sections) {
    const ideaOf = new Map(s.ideas.map((i) => [i.id, i] as const));
    const previousNodes = input.previousPlan.nodes.filter((n) => isCard(n, s.key));
    const old: OldCard[] = previousNodes.flatMap((n) => {
      const o = objectOf.get(n.stableKey!);
      return o ? [{ key: n.stableKey!, objectId: o.objectId, cites: o.sourceUnits ?? [], analysis: n.origin === "analysis", text: nodeText(n) }] : [];
    });
    const fresh: NewCard[] = input.nodes
      .filter((n) => isCard(n, s.key))
      .map((n) => {
        const idea = ideaOf.get(n.id);
        return { nodeId: n.id, key: n.stableKey!, cites: idea?.cites ?? [], analysis: idea?.origin === "analysis" || n.origin === "analysis", text: nodeText(n) };
      });
    const m = matchSectionCards({ section: s.key, old, fresh, previous: input.previous, next: input.next, lineage: input.lineage, reserved: previousNodes.map((n) => n.stableKey!) });
    for (const [id, key] of m.keyOf) rekey.set(id, key);
    for (const out of m.outcomes) {
      if (out.outcome !== "kept_ambiguous" && out.outcome !== "kept_unmatched" && out.outcome !== "kept_legacy") continue;
      const node = previousNodes.find((n) => n.stableKey === out.key)!;
      kept.push(node);
      const o = objectOf.get(out.key)!;
      if (o.excluded || o.locked) continue;
      const earlier = o.review && !o.review.resolved ? o.review.reasons : [];
      const review: CardReview = { reasons: [...new Set([...earlier, out.detail])] };
      extra.push({ kind: "mark_review", target: o.objectId, stableNodeKey: o.stableNodeKey, review });
    }
    report.push({ section: s.key, outcomes: m.outcomes });
  }
  const nodes = [...input.nodes.map((n) => (rekey.has(n.id) && rekey.get(n.id) !== n.stableKey ? { ...n, stableKey: rekey.get(n.id)! } : n)), ...kept];
  return { nodes, extra, report };
}
