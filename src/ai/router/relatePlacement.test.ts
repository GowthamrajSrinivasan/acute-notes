/**
 * #20 Phase C (placement-relate-proposal-2026-11-29.md): the `relate_placement` prompt and the answer check, offline. An answer
 * naming a card, item, column or section that wasn't shown reads as no answer (the router's own pick then stands).
 */
import { describe, expect, it, vi } from "vitest";
import type { AIRuntime } from "@/ai/runtime";
import type { Placement } from "./descent";
import type { CardItems } from "./itemIndex";
import { placeByAI, placementOf, relatePlacementTask, type RelatePlacementInput } from "./relatePlacement";

const INPUT: RelatePlacementInput = {
  content: "Wear OS build is now 1.8.2.",
  sections: [
    { ref: "s1", name: "Release plan" },
    { ref: "s2", name: "Store review" },
  ],
  cards: [
    { ref: "c1", section: "s1", kind: "table", header: ["Platform", "Build", "Status"], items: ["iOS 4.2.0 In QA", "Android 4.2.0 In QA", "Wear OS 1.8.1 Blocked"] },
    { ref: "c2", section: "s1", kind: "list", items: ["Workout streaks widget", "Dark mode for settings"] },
  ],
};

describe("#20 C — relate_placement", () => {
  it("the prompt shows sections, cards with their kind, a table's header and numbered items, and the content", () => {
    const { prompt } = relatePlacementTask.buildPrompt({ input: INPUT });
    expect(prompt).toContain("s1: Release plan");
    expect(prompt).toContain("c1 (a table card in section s1 “Release plan”)\n  header: Platform | Build | Status\n  [0] iOS 4.2.0 In QA");
    expect(prompt).toContain("[2] Wear OS 1.8.1 Blocked");
    expect(prompt).toContain("New content:\nWear OS build is now 1.8.2.");
  });

  it("reads a placement of what was shown", () => {
    expect(placementOf({ card: "c1", action: "cell", item: 2, column: "Build", evidence: "Wear OS 1.8.1" }, INPUT)).toEqual({ action: "cell", card: "c1", section: "s1", item: 2, column: "Build", evidence: "Wear OS 1.8.1" });
    expect(placementOf({ card: "c2", action: "after_item", item: 1 }, INPUT)).toMatchObject({ action: "after_item", card: "c2", item: 1 });
    expect(placementOf({ card: "c2", action: "append", item: 7 }, INPUT)).toMatchObject({ action: "append", item: null });
    expect(placementOf({ card: "none", action: "new_block", section: "s2" }, INPUT)).toMatchObject({ action: "new_block", card: null, section: "s2" });
    expect(placementOf({ card: "none", action: "new_section" }, INPUT)).toMatchObject({ action: "new_section", card: null, section: null });
    expect(placementOf({ card: "c2", action: "duplicate", item: null }, INPUT)).toMatchObject({ action: "duplicate", card: "c2", item: null });
  });

  it("anything not shown, or an edit the card can't take, is no answer", () => {
    expect(placementOf({ card: "c9", action: "append" }, INPUT)).toBeNull();
    expect(placementOf({ card: "c1", action: "cell", item: 2, column: "Owner" }, INPUT)).toBeNull();
    expect(placementOf({ card: "c1", action: "replace_item", item: 5 }, INPUT)).toBeNull();
    expect(placementOf({ card: "c2", action: "table_row" }, INPUT)).toBeNull();
    expect(placementOf({ card: "none", action: "new_block", section: "s9" }, INPUT)).toBeNull();
    expect(placementOf({ card: "c1", action: "move_it" }, INPUT)).toBeNull();
    expect(placementOf("nonsense", INPUT)).toBeNull();
  });
});

// ── placeByAI: the descent's placement with the model's answer ──────────────────────────────────────────────────────

const CARDS: Record<string, CardItems> = {
  k_table: { card: "k_table", section: "f1", kind: "table", text: "", header: ["Platform", "Build", "Status"], items: [{ block: 0, part: 0, text: "iOS 4.2.0 In QA" }, { block: 0, part: 1, text: "Wear OS 1.8.1 Blocked" }] },
  k_list: { card: "k_list", section: "f1", kind: "list", text: "", items: [{ block: "b1", text: "Workout streaks widget" }, { block: "b2", text: "Dark mode for settings" }] },
};
const SECTIONS = [
  { id: "f1", name: "Release plan" },
  { id: "f2", name: "Store review" },
];
const DESCENT: Placement = { action: "append", card: "k_list", section: "f1", near: null, item: null, column: null, relation: "NEW", routing: 0.5, update: 0.5, ranked: ["k_list", "k_table"], scores: [{ card: "k_list", routing: 0.5 }, { card: "k_table", routing: 0.4 }], options: [{ card: "k_list", section: "f1", action: "append", item: null, column: null, relation: "NEW", update: 0.5, routing: 0.5 }], steps: ["descent"] };
const answering = (answer: unknown) => ({ run: vi.fn(async () => ({ data: answer })) }) as unknown as AIRuntime & { run: ReturnType<typeof vi.fn> };
const index = { card: (id: string) => CARDS[id] };

describe("#20 C — placeByAI", () => {
  it("the model's card comes first, with its edit as that card's option; the prompt shows the descent's top cards", async () => {
    const runtime = answering({ card: "c2", action: "cell", item: 1, column: "Build", evidence: "Wear OS 1.8.1" });
    const r = await placeByAI(runtime, "Wear OS build is now 1.8.2.", DESCENT, index, SECTIONS);
    expect(r!.placement).toMatchObject({ action: "cell", card: "k_table", section: "f1", item: 1, column: "Build", relation: "SUPERSEDES", ranked: ["k_table", "k_list"] });
    expect(r!.placement.options[0]).toMatchObject({ card: "k_table", action: "cell", item: 1, column: "Build" });
    expect(r!.placement.steps.at(-1)).toBe("AI: cell — “Wear OS 1.8.1”");
    const input = runtime.run.mock.calls[0]![1] as RelatePlacementInput;
    expect(input.cards.map((c) => c.ref)).toEqual(["c1", "c2"]);
    expect(input.cards[1]!.header).toEqual(["Platform", "Build", "Status"]);
  });

  it("a new card in a section, and a duplicate, read through", async () => {
    expect((await placeByAI(answering({ card: "none", action: "new_block", section: "s2" }), "x", DESCENT, index, SECTIONS))!.placement).toMatchObject({ action: "new_block", card: null, section: "f2" });
    expect((await placeByAI(answering({ card: "c1", action: "duplicate", item: 0 }), "x", DESCENT, index, SECTIONS))!.placement).toMatchObject({ action: "duplicate", card: "k_list", item: 0, relation: "DUPLICATE" });
  });

  it("'belongs nowhere' stays the descent's (no call); a failure or an unreadable answer leaves the descent's answer", async () => {
    const runtime = answering({ card: "c1", action: "append" });
    expect(await placeByAI(runtime, "x", { ...DESCENT, action: "new_section" }, index, SECTIONS)).toBeNull();
    expect(runtime.run).not.toHaveBeenCalled();
    expect(await placeByAI(answering({ card: "c9", action: "append" }), "x", DESCENT, index, SECTIONS)).toBeNull();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const failing = { run: vi.fn(async () => { throw new Error("503"); }) } as unknown as AIRuntime;
    expect(await placeByAI(failing, "x", DESCENT, index, SECTIONS)).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
