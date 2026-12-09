/**
 * "Update from new content" on a distil canvas when one passage of an existing section is edited (Study Mode's report,
 * 2026-11-15): the "# Caching notes" doc of `e2e/local/notesStudy.local.spec.ts`, answered by the scripted distiller.
 *
 * Was a pre-existing gap (not a regression of the Stage 1 / stale-target work): `updateOutlined` (update.ts) regenerated an
 * EDITED existing section through `settle` → `changedInput` + `generateSection`, a preserve-style prompt with no unit
 * labels and no `noteModel: "distil"`, so the distiller answered with the analysis card alone; positional stable keys
 * (`<section> § text#N`, `keys.ts` `ordinalKeyer`) then paired that analysis card with the "500" card and removed the
 * other two. Fix (a): in distil mode `settle` generates an edited section the way a new one is (`visualizeOutlined` with
 * `sourceUnits`, no outline call), so its cards cite the next version's units and keep their positions. Fix (b),
 * citation-aware matching (`cardMatch.ts`, behind `CITATION_MATCH_CONFIG`, off), keys a regenerated section's cards by
 * what they cite instead of position: the passage suites run with it off (A only) and again with it on (A+B).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ChangeSet } from "@/ai/changes/changeSet";
import type { UnitSet } from "@/ai/fidelity/contracts";
import { distiller } from "@/ai/fidelity/__fixtures__/knowledge/mockDistiller";
import type { AIRequest } from "@/ai/types";
import { ungroup } from "@/ai/visual-plan/groups";
import type { VisualPlan } from "@/ai/visual-plan/types";
import { visualizeContent } from "@/ai/visualize/visualize";
import { FIDELITY_CONFIG } from "@/config/fidelity";
import { accepted, context, parse, runtimeWith, type Accepted } from "@/testUtils/reconcileHarness";
import type { AIResponse } from "@/ai/types";
import { KEPT_LEGACY, KEPT_UNMATCHED } from "./cardMatch";
import { sourceOrganisation, updateFromNewContent, updateNoteModel } from "./update";

const DOC = `# Caching notes

## Retries

Retries can improve reliability when the cache holds a valid result. They must stop after 3 attempts, however short the outage.

## Limits

The cache keeps at most 500 entries per tenant. Entries expire after 30 minutes. Thanks for reading.
`;
const respond = distiller({ uncitedIn: /expire after/, persistent: true });
const LIMITS = "Caching notes › Limits";

/** A distil first run, accepted as the writer would (citations, note model, the content as a block). */
async function distilCanvas(): Promise<Accepted> {
  const { changeSet } = await visualizeContent({ text: DOC, operationId: "op_1", title: "Visualize", context }, runtimeWith(respond).runtime, { parseMarkdown: parse });
  const a = accepted(changeSet!);
  const cards = changeSet!.knowledge?.cards ?? {};
  const plan = ungroup(changeSet!.contentSource!.plan as VisualPlan);
  const existing = a.existing.map((o) => {
    const k = cards[o.stableNodeKey];
    const n = plan.nodes.find((x) => x.stableKey === o.stableNodeKey);
    const md = n?.type === "text" ? (n.content as { markdown?: string }).markdown : undefined;
    return { ...o, noteModel: "distil" as const, ...(k?.sourceUnits.length ? { sourceUnits: k.sourceUnits } : {}), ...(md ? { rich: { content: parse(md), title: n!.title } } : {}) };
  });
  return { ...a, existing, previous: { ...a.previous, units: changeSet!.contentSource!.units as UnitSet } };
}

async function update(a: Accepted, text: string, citationMatching?: boolean, reply: (req: AIRequest) => AIResponse = respond) {
  const prompts: AIRequest[] = [];
  const { runtime } = runtimeWith((req) => (prompts.push(req), reply(req)));
  const r = await updateFromNewContent({ ...a, text, operationId: "op_2", title: "Update from new content", context }, runtime, { parseMarkdown: parse, ...(citationMatching !== undefined ? { citationMatching } : {}) });
  return { r, prompts };
}

const objectOf = (a: Accepted, key: string) => a.existing.find((o) => o.stableNodeKey === key)!.objectId;
const touched = (set: ChangeSet | null | undefined) => (set?.changes ?? []).flatMap((c) => ("target" in c ? [c.target] : []));

describe.each([
  ["Fix A only (citation matching off)", false],
  ["Fix A + B (citation matching on)", true],
] as const)("distil: editing one passage of an existing section — %s", (_name, matching) => {
  const initial = FIDELITY_CONFIG.noteModel;
  beforeEach(() => void (FIDELITY_CONFIG.noteModel = "distil"));
  afterEach(() => void (FIDELITY_CONFIG.noteModel = initial));

  it("the edited section is regenerated with a labelled distil prompt (fix (a)): only the edited passage's card is updated", async () => {
    const a = await distilCanvas();
    const { r, prompts } = await update(a, DOC.replace("30 minutes", "45 minutes"), matching);
    expect(r.reanalyzedUnits).toEqual([LIMITS]);
    const asked = prompts.filter((p) => p.task === "generate_visual_plan");
    expect(asked.length).toBeGreaterThan(0);
    // Unit labels ("P1.1 …") in every generation of the section, so the distiller can cite.
    for (const p of asked) expect(p.prompt.slice(p.prompt.lastIndexOf("Content to visualize:"))).toMatch(/^[PL]\d+\.\d+ /m);
    const byKey = new Map(r.reconciliation.items.map((i) => [i.state === "add" ? i.node.stableKey : i.object.stableNodeKey, i] as const));
    expect(byKey.get(`${LIMITS} § text#0`)!.state).toBe("unchanged"); // the "500" card
    expect(byKey.get(`${LIMITS} § text#1`)!.state).toBe("update_clean"); // the "expire" card
    expect(byKey.get(`${LIMITS} § text#2`)!.state).toBe("unchanged"); // the analysis card
  });

  it("expected: the “500” card (its passage unchanged) is left alone; the edited passage's card is regenerated, citing it", async () => {
    const a = await distilCanvas();
    const { r } = await update(a, DOC.replace("30 minutes", "45 minutes"), matching);
    const set = r.changeSet!;
    expect(touched(set)).not.toContain(objectOf(a, `${LIMITS} § text#0`));
    expect(set.conflicts ?? []).toEqual([]);
    expect(set.changes.filter((c) => c.kind === "remove")).toEqual([]);
    const units = set.contentSource!.units!.units;
    const expire = units.find((u) => /45 minutes/.test(u.text))!.id;
    // The planted failure leaves the "expire" card uncited, so the one to check is the "500" one after its own edit:
    const { r: r2 } = await update(a, DOC.replace("500 entries", "600 entries"), matching);
    const cards = Object.values(r2.changeSet!.knowledge?.cards ?? {});
    expect(expire).toBeDefined();
    expect(cards.some((c) => c.sourceUnits.some((u) => r2.changeSet!.contentSource!.units!.units.find((x) => x.id === u && /600 entries/.test(x.text))))).toBe(true);
    // The "500" card itself is regenerated to "600" in place (same object), citing the new unit; nothing removed or flagged.
    const units2 = r2.changeSet!.contentSource!.units!.units;
    const item = r2.reconciliation.items.find((i) => i.state !== "add" && i.object.stableNodeKey === `${LIMITS} § text#0`)!;
    expect(item.state).toBe("update_clean");
    expect(r2.changeSet!.knowledge!.cards[`${LIMITS} § text#0`]!.sourceUnits.some((u) => /600 entries/.test(units2.find((x) => x.id === u)!.text))).toBe(true);
    expect(r2.changeSet!.changes.filter((c) => c.kind === "remove" || c.kind === "mark_review")).toEqual([]);
    expect(r2.cardMatching === undefined).toBe(!matching);
  });
});

describe("Fix B: a regenerated section whose reply drops cards (the Study report's failure shape)", () => {
  const initial = FIDELITY_CONFIG.noteModel;
  beforeEach(() => void (FIDELITY_CONFIG.noteModel = "distil"));
  afterEach(() => void (FIDELITY_CONFIG.noteModel = initial));
  /** The section's regeneration answers with its analysis card alone, as the preserve-prompted distiller did before Fix A. */
  const analysisOnly = (req: AIRequest): AIResponse => {
    const res = respond(req);
    if (req.task !== "generate_visual_plan") return res;
    const full = JSON.parse(res.text) as { nodes: { origin?: string }[] };
    return { ...res, text: JSON.stringify({ ...full, nodes: full.nodes.filter((n) => n.origin === "analysis") }) };
  };
  const states = (r: Awaited<ReturnType<typeof update>>["r"]) => new Map(r.reconciliation.items.map((i) => [i.state === "add" ? i.node.stableKey : i.object.stableNodeKey, i.state] as const));

  it("off (positional keys): the analysis card lands on the “500” card's object and the other two are proposed for removal", async () => {
    const a = await distilCanvas();
    const { r } = await update(a, DOC.replace("30 minutes", "45 minutes"), false, analysisOnly);
    expect(states(r).get(`${LIMITS} § text#0`)).toBe("update_clean");
    expect(r.removals.map((x) => x.key).sort()).toEqual([`${LIMITS} § text#1`, `${LIMITS} § text#2`]);
  });

  it("on: the analysis card keeps its own object; the “500” and legacy cards are kept as they are and flagged; nothing removed", async () => {
    const a = await distilCanvas();
    const { r } = await update(a, DOC.replace("30 minutes", "45 minutes"), true, analysisOnly);
    const s = states(r);
    expect([s.get(`${LIMITS} § text#0`), s.get(`${LIMITS} § text#1`), s.get(`${LIMITS} § text#2`)]).toEqual(["unchanged", "unchanged", "unchanged"]);
    expect(r.removals).toEqual([]);
    const marks = (r.changeSet?.changes ?? []).flatMap((c) => (c.kind === "mark_review" ? [[c.stableNodeKey, c.review.reasons.at(-1)] as const] : []));
    expect(marks).toEqual([
      [`${LIMITS} § text#0`, KEPT_UNMATCHED],
      [`${LIMITS} § text#1`, KEPT_LEGACY],
    ]);
    expect(r.cardMatching).toEqual([
      {
        section: LIMITS,
        outcomes: [
          { key: `${LIMITS} § text#0`, outcome: "kept_unmatched", detail: KEPT_UNMATCHED },
          { key: `${LIMITS} § text#2`, outcome: "matched", to: expect.any(String), by: "analysis_position" },
          { key: `${LIMITS} § text#1`, outcome: "kept_legacy", detail: KEPT_LEGACY },
        ],
      },
    ]);
  });
});

describe("the update's note model is the canvas's own (Fix A: `updateNoteModel`)", () => {
  const initial = FIDELITY_CONFIG.noteModel;
  afterEach(() => void (FIDELITY_CONFIG.noteModel = initial));
  const labelled = (prompts: AIRequest[]) => prompts.filter((p) => p.task === "generate_visual_plan").some((p) => /^[PL]\d+\.\d+ /m.test(p.prompt.slice(p.prompt.lastIndexOf("Content to visualize:"))));

  it("derivation: distil-stamped objects AND a version with units → distil; otherwise the developer setting (preserve by default)", () => {
    FIDELITY_CONFIG.noteModel = "preserve";
    const withUnits = { units: { units: [{ id: "u1", text: "x", kind: "sentence" }], nextId: 2 } as unknown as UnitSet };
    const none = {};
    expect(updateNoteModel([{ noteModel: "distil" }, { noteModel: "distil" }], withUnits)).toBe("distil"); // distil canvas
    expect(updateNoteModel([{}, {}], none)).toBe("preserve"); // preserve canvas (preserve is never stamped: it is the absence)
    expect(updateNoteModel([{ noteModel: "preserve" }], none)).toBe("preserve");
    expect(updateNoteModel([], withUnits)).toBe("preserve"); // nothing of the source on the canvas
    expect(updateNoteModel([{}, { noteModel: "distil" }], withUnits)).toBe("distil"); // mixed objects: one distil object is enough (as `sourceOrganisation`)
    expect(updateNoteModel([{ noteModel: "distil" }], none)).toBe("preserve"); // legacy: stamped objects, version without units → the setting
    expect(updateNoteModel([{ noteModel: "distil" }], { units: { units: [], nextId: 1 } as unknown as UnitSet })).toBe("preserve");
    FIDELITY_CONFIG.noteModel = "distil";
    expect(updateNoteModel([{}, {}], none)).toBe("distil"); // unmarked canvases keep following the developer setting, as before
  });

  it("a distil canvas updates as distil with the setting left at preserve (as after a reload)", async () => {
    FIDELITY_CONFIG.noteModel = "distil";
    const a = await distilCanvas();
    FIDELITY_CONFIG.noteModel = "preserve";
    const { r, prompts } = await update(a, DOC.replace("30 minutes", "45 minutes"));
    expect(labelled(prompts)).toBe(true);
    expect(r.changeSet!.metadata.noteModel).toBe("distil");
    expect(r.changeSet!.contentSource!.units).toBeDefined();
    expect(touched(r.changeSet)).not.toContain(objectOf(a, `${LIMITS} § text#0`));
  });

  it("a preserve canvas still updates as preserve: unlabelled prompts, no note model on the set", async () => {
    FIDELITY_CONFIG.noteModel = "preserve";
    const { changeSet } = await visualizeContent({ text: DOC, operationId: "op_1", title: "Visualize", context }, runtimeWith(respond).runtime, { parseMarkdown: parse });
    const a = accepted(changeSet!);
    expect(a.existing.every((o) => !o.noteModel)).toBe(true);
    const { r, prompts } = await update(a, DOC.replace("30 minutes", "45 minutes"));
    expect(labelled(prompts)).toBe(false);
    expect(r.changeSet?.metadata.noteModel).toBeUndefined();
    expect(r.changeSet?.knowledge).toBeUndefined();
  });

  // Promotion contract P0, N3: a pinned note or an added passage is stamped distil (the Notes view needs it), but it is the
  // user's card, opted out of updates. It must not switch a preserve canvas's updates to distil.
  it("derivation: opted-out and pinned/passage objects never decide the note model (N3)", () => {
    FIDELITY_CONFIG.noteModel = "preserve";
    const withUnits = { units: { units: [{ id: "u1", text: "x", kind: "sentence" }], nextId: 2 } as unknown as UnitSet };
    const pin = { noteModel: "distil" as const, excluded: true, stableNodeKey: "promoted § gen_run1 § g1" };
    expect(updateNoteModel([{}, pin], withUnits)).toBe("preserve");
    expect(updateNoteModel([{}, { ...pin, stableNodeKey: "openui § g1" }], withUnits)).toBe("preserve");
    expect(updateNoteModel([{}, { ...pin, stableNodeKey: "passage § u1" }], withUnits)).toBe("preserve");
    // A pin someone already let updates reach (before the N1 fix) still doesn't count: its key is the user's.
    expect(updateNoteModel([{}, { ...pin, excluded: false }], withUnits)).toBe("preserve");
    // A real distil card next to a pin: the canvas is distil.
    expect(updateNoteModel([{ noteModel: "distil", excluded: false, stableNodeKey: `${LIMITS} § text#0` }, pin], withUnits)).toBe("distil");
    expect(sourceOrganisation([{}, pin])).toBe("v1");
  });

  it("a preserve canvas with one pinned note still updates as preserve (N3)", async () => {
    FIDELITY_CONFIG.noteModel = "distil";
    const { changeSet: distilled } = await visualizeContent({ text: DOC, operationId: "op_0", title: "Visualize", context }, runtimeWith(respond).runtime, { parseMarkdown: parse });
    FIDELITY_CONFIG.noteModel = "preserve";
    const { changeSet } = await visualizeContent({ text: DOC, operationId: "op_1", title: "Visualize", context }, runtimeWith(respond).runtime, { parseMarkdown: parse });
    const a = accepted(changeSet!);
    // The pinned card, as the writer stores it: the source's link at this version, distil-stamped, opted out.
    const sample = a.existing[0]!;
    const pinned = { ...sample, objectId: "pinned", stableNodeKey: "promoted § gen_run1 § g1", excluded: true, noteModel: "distil" as const, sourceUnits: ["u1"] };
    // Every recorded version has units (sources.ts records them on Accept, whatever the note model).
    const withPin: Accepted = { ...a, existing: [...a.existing, pinned], previous: { ...a.previous, units: distilled!.contentSource!.units as UnitSet } };
    const { r, prompts } = await update(withPin, DOC.replace("30 minutes", "45 minutes"));
    expect(labelled(prompts)).toBe(false);
    expect(r.changeSet?.metadata.noteModel).toBeUndefined();
    expect(touched(r.changeSet)).not.toContain("pinned");
  });
});
