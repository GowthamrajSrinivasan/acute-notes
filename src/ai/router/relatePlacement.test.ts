/**
 * #20 Phase C (placement-relate-proposal-2026-11-29.md): the `relate_placement` prompt and the answer check, offline. An answer
 * naming a card, item, column or section that wasn't shown reads as no answer (the router's own pick then stands).
 */
import { describe, expect, it } from "vitest";
import { placementOf, relatePlacementTask, type RelatePlacementInput } from "./relatePlacement";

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
