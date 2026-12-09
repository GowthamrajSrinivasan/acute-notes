import { describe, expect, it } from "vitest";
import type { Lineage, LineageEntry, SourceUnit, UnitSet } from "@/ai/fidelity/contracts";
import type { VisualNode } from "@/ai/visual-plan/types";
import { applyCardMatching, CITATION_MATCH_CONFIG, KEPT_AMBIGUOUS, KEPT_LEGACY, KEPT_UNMATCHED, matchSectionCards, type NewCard, type OldCard } from "./cardMatch";
import type { ExistingObject } from "./classify";

const S = "Doc › Limits";
const k = (n: number) => `${S} § text#${n}`;
const u = (id: string, text: string): SourceUnit => ({ id, kind: "sentence", text, hash: `h-${text}`, topic: S, span: { start: 0, end: text.length } });
const set = (...units: SourceUnit[]): UnitSet => ({ units, nextId: 99 });
const lineage = (...entries: LineageEntry[]): Lineage => ({ fromVersion: 1, toVersion: 2, entries });
const same = (id: string): LineageEntry => ({ state: "unchanged", from: id, to: id });
const changed = (id: string): LineageEntry => ({ state: "changed", from: id, to: id });

const PREV = set(u("u1", "The cache keeps at most 500 entries."), u("u2", "Entries expire after 30 minutes."), u("u3", "Retries stop after 3 attempts."));
const NEXT = set(u("u1", "The cache keeps at most 600 entries."), u("u2", "Entries expire after 30 minutes."), u("u3", "Retries stop after 3 attempts."));
const LIN = lineage(changed("u1"), same("u2"), same("u3"));

const old = (n: number, cites: string[], extra: Partial<OldCard> = {}): OldCard => ({ key: k(n), objectId: `el_${n}`, cites, analysis: false, text: "", ...extra });
const fresh = (id: string, n: number, cites: string[], extra: Partial<NewCard> = {}): NewCard => ({ nodeId: id, key: k(n), cites, analysis: false, text: "", ...extra });
const run = (o: OldCard[], f: NewCard[], over: { lineage?: Lineage; next?: UnitSet } = {}) =>
  matchSectionCards({ section: S, old: o, fresh: f, previous: PREV, next: over.next ?? NEXT, lineage: over.lineage ?? LIN, reserved: o.map((x) => x.key) });
const outcome = (m: ReturnType<typeof run>, key: string) => m.outcomes.find((o) => o.key === key);

describe("citation-aware card matching (Fix B): the switch", () => {
  it("is off by default", () => expect(CITATION_MATCH_CONFIG.enabled).toBe(false));
});

describe("matchSectionCards", () => {
  it("unchanged: each card keeps its key through the unit it cites", () => {
    const m = run([old(0, ["u2"]), old(1, ["u3"])], [fresh("a", 0, ["u2"]), fresh("b", 1, ["u3"])]);
    expect(m.keyOf.get("a")).toBe(k(0));
    expect(m.keyOf.get("b")).toBe(k(1));
    expect(m.outcomes.every((o) => o.outcome === "matched")).toBe(true);
  });

  it("changed: the card citing the changed unit keeps the old card's identity (lineage changed → next id)", () => {
    const m = run([old(0, ["u1"])], [fresh("a", 0, ["u1"])]);
    expect(outcome(m, k(0))).toEqual({ key: k(0), outcome: "matched", to: "a", by: "citations" });
  });

  it("changed with a new id: lineage maps the old cite to the next version's unit", () => {
    const next = set(u("u7", "The cache keeps at most 600 entries."), u("u2", "Entries expire after 30 minutes."));
    const m = run([old(0, ["u1"])], [fresh("a", 0, ["u7"])], { next, lineage: lineage({ state: "changed", from: "u1", to: "u7" }, same("u2"), { state: "removed", from: "u3" }) });
    expect(m.keyOf.get("a")).toBe(k(0));
  });

  it("reordered: keys follow citations, not position", () => {
    const m = run([old(0, ["u1"]), old(1, ["u2"]), old(2, ["u3"])], [fresh("c", 0, ["u3"]), fresh("a", 1, ["u1"]), fresh("b", 2, ["u2"])]);
    expect([m.keyOf.get("a"), m.keyOf.get("b"), m.keyOf.get("c")]).toEqual([k(0), k(1), k(2)]);
  });

  it("duplicated: two new cards citing the same unit equally → no identity transfer, the old card kept and flagged, both added as new", () => {
    const m = run([old(0, ["u1"])], [fresh("a", 0, ["u1"]), fresh("b", 1, ["u1"])]);
    expect(outcome(m, k(0))).toEqual({ key: k(0), outcome: "kept_ambiguous", detail: KEPT_AMBIGUOUS });
    expect(m.keyOf.get("a")).not.toBe(k(0));
    expect(m.keyOf.get("b")).not.toBe(k(0));
    expect(new Set(m.keyOf.values()).size).toBe(2);
  });

  it("a strict best by overlap wins over a weaker candidate (no tie)", () => {
    const m = run([old(0, ["u1"])], [fresh("a", 0, ["u1", "u2", "u3"]), fresh("b", 1, ["u1"])]);
    expect(m.keyOf.get("b")).toBe(k(0));
    expect(m.keyOf.get("a")).not.toBe(k(0));
  });

  it("deleted: every cited unit removed → the removal is proposed (no new card takes its key)", () => {
    const m = run([old(0, ["u1"]), old(1, ["u2"])], [fresh("b", 0, ["u2"])], { lineage: lineage({ state: "removed", from: "u1" }, same("u2"), same("u3")) });
    expect(outcome(m, k(0))).toEqual({ key: k(0), outcome: "removed" });
    expect(m.keyOf.get("b")).toBe(k(1)); // not text#0, which position alone would have given it
  });

  it("partially removed: the card still matches through the units that remain", () => {
    const m = run([old(0, ["u1", "u2"])], [fresh("a", 0, ["u1"])], { lineage: lineage(changed("u1"), { state: "removed", from: "u2" }, same("u3")) });
    expect(m.keyOf.get("a")).toBe(k(0));
  });

  it("ambiguous lineage: a cited unit that is an ambiguous candidate → kept and flagged, never matched", () => {
    const m = run([old(0, ["u1"])], [fresh("a", 0, ["u1"])], { lineage: lineage({ state: "ambiguous", to: "u1", candidates: ["u1", "u3"] }, same("u2")) });
    expect(outcome(m, k(0))?.outcome).toBe("kept_ambiguous");
    expect(m.keyOf.get("a")).not.toBe(k(0));
  });

  it("two old cards whose passages are now on one card → neither transfers its identity", () => {
    const m = run([old(0, ["u1"]), old(1, ["u2"])], [fresh("a", 0, ["u1", "u2"])]);
    expect(m.outcomes.map((o) => o.outcome)).toEqual(["kept_ambiguous", "kept_ambiguous"]);
    expect([k(0), k(1)]).not.toContain(m.keyOf.get("a"));
  });

  it("a cited card whose passages no new card cites → kept unmatched and flagged", () => {
    const m = run([old(0, ["u1"])], [fresh("a", 0, ["u2"])]);
    expect(outcome(m, k(0))).toEqual({ key: k(0), outcome: "kept_unmatched", detail: KEPT_UNMATCHED });
    expect(m.keyOf.get("a")).toBe(k(1));
  });

  it("legacy uncited cards: never matched to a cited card; matched to an uncited one only by a clear mutual word overlap; else kept", () => {
    const legacy = old(0, [], { text: "Entries expire\nEntries expire after 30 minutes." });
    // A cited card with the same words is not a candidate.
    const m1 = run([legacy], [fresh("a", 0, ["u2"], { text: "Entries expire\nEntries expire after 30 minutes." })]);
    expect(outcome(m1, k(0))).toEqual({ key: k(0), outcome: "kept_legacy", detail: KEPT_LEGACY });
    expect(m1.keyOf.get("a")).toBe(k(1));
    // An uncited one that says nearly the same thing is.
    const m2 = run([legacy], [fresh("a", 0, [], { text: "Entries expire\nEntries expire after 45 minutes." })]);
    expect(outcome(m2, k(0))).toMatchObject({ outcome: "matched", by: "legacy_text" });
    // An unrelated uncited card is not.
    const m3 = run([legacy], [fresh("a", 0, [], { text: "Retries\nRetries stop after 3 attempts." })]);
    expect(outcome(m3, k(0))?.outcome).toBe("kept_legacy");
    // Cites of another version (unknown to the previous units) count as legacy.
    expect(outcome(run([old(0, ["u42"])], [fresh("a", 0, ["u1"])]), k(0))?.outcome).toBe("kept_legacy");
  });

  it("analysis vs fact: an analysis card is matched only to an analysis card, by position among analysis cards; never to a fact card", () => {
    // The Study report's failure: the reply holds only the analysis card, whose positional key is the "500" card's.
    const o = [old(0, ["u1"]), old(1, []), old(2, [], { analysis: true })];
    const m = run(o, [fresh("x", 0, [], { analysis: true })]);
    expect(m.keyOf.get("x")).toBe(k(2));
    expect(outcome(m, k(0))?.outcome).toBe("kept_unmatched");
    expect(outcome(m, k(1))?.outcome).toBe("kept_legacy");
    // A fact card never takes an analysis card's key, and an old analysis card with no counterpart is proposed for removal.
    const m2 = run([old(0, [], { analysis: true }), old(1, ["u2"])], [fresh("f", 0, ["u2"]), fresh("g", 1, ["u3"])]);
    expect(m2.keyOf.get("f")).toBe(k(1));
    expect(m2.keyOf.get("g")).toBe(k(2));
    expect(outcome(m2, k(0))).toEqual({ key: k(0), outcome: "removed" });
  });
});

describe("applyCardMatching", () => {
  const text = (id: string, key: string, title: string, extra: Partial<VisualNode> = {}): VisualNode => ({ id, type: "text", stableKey: key, title, content: { markdown: title }, ...extra }) as VisualNode;
  const title = (id: string): VisualNode => ({ id, type: "heading", role: "section", stableKey: `${S} § group#0`, content: { text: "Limits", level: 2 } }) as unknown as VisualNode;
  const obj = (key: string, extra: Partial<ExistingObject> = {}): ExistingObject => ({ objectId: `el_${key}`, stableNodeKey: key, baseline: "b", current: "b", excluded: false, shape: "block", ...extra });
  const previousPlan = { nodes: [title("g"), text("p0", k(0), "500 entries"), text("p1", k(1), "Expire after 30"), text("p2", k(2), "What it means", { origin: "analysis" })] };

  it("rekeys the section's new cards, puts kept cards back as they were and marks them for review; titles and other sections untouched", () => {
    const nodes = [title("v_g"), text("v_a", k(0), "What it means", { origin: "analysis" }), text("other", "Doc › Retries § text#0", "x")];
    const existing = [obj(`${S} § group#0`), obj(k(0), { sourceUnits: ["u1"] }), obj(k(1), { review: { reasons: ["earlier"] } }), obj(k(2))];
    const r = applyCardMatching({ nodes, sections: [{ key: S, ideas: [{ id: "v_a", cites: [], origin: "analysis" }] }], previousPlan, existing, previous: PREV, next: NEXT, lineage: LIN });
    expect(r.nodes.map((n) => [n.id, n.stableKey])).toEqual([
      ["v_g", `${S} § group#0`],
      ["v_a", k(2)],
      ["other", "Doc › Retries § text#0"],
      ["p0", k(0)],
      ["p1", k(1)],
    ]);
    expect(r.extra).toEqual([
      { kind: "mark_review", target: `el_${k(0)}`, stableNodeKey: k(0), review: { reasons: [KEPT_UNMATCHED] } },
      { kind: "mark_review", target: `el_${k(1)}`, stableNodeKey: k(1), review: { reasons: ["earlier", KEPT_LEGACY] } },
    ]);
  });

  it("an opted-out or locked kept card is put back but never marked", () => {
    const existing = [obj(k(0), { sourceUnits: ["u1"], excluded: true }), obj(k(1), { locked: "card" }), obj(k(2))];
    const r = applyCardMatching({ nodes: [], sections: [{ key: S, ideas: [] }], previousPlan, existing, previous: PREV, next: NEXT, lineage: LIN });
    expect(r.nodes.map((n) => n.id)).toEqual(["p0", "p1"]);
    expect(r.extra).toEqual([]);
  });
});
