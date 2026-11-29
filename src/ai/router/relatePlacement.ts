/**
 * #20 Phase C (`.ai/docs/update-engine/placement-relate-proposal-2026-11-29.md`): an AI step for "Place content". The descent
 * finds the right card among its top three most of the time (83 % on 5f dev) but chooses the right edit far less often (32 %):
 * which edit a piece of content is — a changed item, an addition after one, a table row or cell, something the notes already say,
 * a new card — is a judgment only a reading of the content can make.
 *
 * One call (`relate_placement`, the decision model first) reads the content, the section names and up to `MAX_CARDS` candidate
 * cards with their items numbered, and answers one placement: the card (or none), the edit, the item and column it anchors on,
 * the section for a new card, and a short quote as evidence. It never edits content; the app plans the edit from the answer as it
 * does from the router's. An answer naming a card, item, column or section that wasn't shown reads as no answer.
 */
import { z } from "zod";
import { getTaskRegistry, type TaskDefinition, type TaskRegistry } from "@/ai/tasks";

export const PLACEMENT_ACTIONS = ["replace_item", "after_item", "append", "table_row", "cell", "duplicate", "new_block", "new_section"] as const;
export type PlacementAction = (typeof PLACEMENT_ACTIONS)[number];

export const MAX_CARDS = 3;
const MAX_ITEMS = 60;

export const relatePlacementInput = z.object({
  content: z.string().min(1).max(4_000),
  sections: z.array(z.object({ ref: z.string().min(1), name: z.string().max(200) })).max(40),
  cards: z
    .array(
      z.object({
        ref: z.string().min(1),
        section: z.string().min(1),
        kind: z.enum(["text", "list", "todo", "table"]),
        header: z.array(z.string().max(200)).max(20).optional(),
        items: z.array(z.string().max(600)).max(MAX_ITEMS),
      }),
    )
    .min(1)
    .max(MAX_CARDS),
});
export type RelatePlacementInput = z.infer<typeof relatePlacementInput>;
export const relatePlacementEnvelope = z.looseObject({ action: z.unknown() });

export const relatePlacementTask: TaskDefinition<RelatePlacementInput, unknown> = {
  task: "relate_placement",
  inputSchema: relatePlacementInput,
  outputSchema: relatePlacementEnvelope,
  buildPrompt: ({ input, repairFeedback }) => {
    const sectionName = new Map(input.sections.map((s) => [s.ref, s.name] as const));
    const sections = input.sections.map((s) => `${s.ref}: ${s.name}`).join("\n");
    const cards = input.cards
      .map((c) => {
        const head = `${c.ref} (a ${c.kind} card in section ${c.section} “${sectionName.get(c.section) ?? ""}”)`;
        const header = c.kind === "table" && c.header ? `\n  header: ${c.header.join(" | ")}` : "";
        const items = c.items.map((t, i) => `\n  [${i}] ${t}`).join("");
        return `${head}${header}${items}`;
      })
      .join("\n\n");
    const prompt =
      `A user is adding new content to their notes. Decide where it goes and what edit it is, among the candidate cards below ` +
      `(each with its items numbered from 0: a list's items, a text card's sentences, a table's rows).\n\n` +
      `Edits:\n` +
      `- "duplicate": an item already says this, in any words, and the content brings nothing new — no new value, fact, name or condition. ` +
      `Nothing should be added. Give "card" and "item" (the one that already says it). A rewording of an item is a duplicate, not a replacement.\n` +
      `- "replace_item": it changes or corrects one item — a new value, a newer version, a correction: something the item says differently. Give "card" and "item".\n` +
      `- "after_item": it is a new item that belongs right after one item of a list, checklist or text card. Give "card" and "item" (the one it follows).\n` +
      `- "append": it adds to a card, at its end, with no particular item it follows. Give "card".\n` +
      `- "table_row": it is a new row of a table card. Give "card".\n` +
      `- "cell": it changes one value of an existing table row. Give "card", "item" (the row) and "column" (the header of the column it changes).\n` +
      `- "new_block": none of the cards can take it, but its subject is one of the sections' subjects. Give "section".\n` +
      `- "new_section": none of the sections is about its subject (a topic the notes don't cover yet), even if a card shares a word with it.\n\n` +
      `Prefer the smallest edit that keeps the notes right: a changed value replaces the item that holds it, it is not appended next to it. ` +
      `Use only the card, item, section and column references shown.\n\n` +
      `Reply with JSON only, exactly this shape:\n` +
      `{"card":"c1","action":"replace_item","item":2,"column":null,"section":null,"evidence":"<a short quote from the card that decides it>"}\n` +
      `(For "new_block": {"card":"none","action":"new_block","item":null,"column":null,"section":"s2","evidence":"…"}; for "new_section": card "none", section null.)\n\n` +
      `Sections:\n${sections}\n\nCandidate cards:\n\n${cards}\n\nNew content:\n${input.content}`;
    return {
      systemPrompt: "You are an information architect keeping a user's notes up to date. You choose where new content goes and the smallest edit that files it; you never invent references.",
      prompt: repairFeedback ? `${prompt}\n\n${repairFeedback}` : prompt,
    };
  },
  policy: { preferDecisionModel: true },
  timeoutMs: 60_000,
};

export function registerRelatePlacementTask(registry: TaskRegistry): void {
  if (!registry.has(relatePlacementTask.task)) registry.register(relatePlacementTask as TaskDefinition<never, unknown>);
}
registerRelatePlacementTask(getTaskRegistry());

/** One placement, in the input's references resolved back: card and section are the caller's refs. */
export interface PlacementAnswer {
  action: PlacementAction;
  card: string | null;
  section: string | null;
  item: number | null;
  column: string | null;
  evidence: string;
}

/** The model's answer checked against what was shown (see module doc); null when it isn't a placement of what was shown. */
export function placementOf(data: unknown, input: RelatePlacementInput): PlacementAnswer | null {
  if (!data || typeof data !== "object") return null;
  const r = data as { card?: unknown; action?: unknown; item?: unknown; column?: unknown; section?: unknown; evidence?: unknown };
  const action = PLACEMENT_ACTIONS.find((a) => a === r.action);
  if (!action) return null;
  const evidence = typeof r.evidence === "string" ? r.evidence.slice(0, 300) : "";
  if (action === "new_section") return { action, card: null, section: null, item: null, column: null, evidence };
  if (action === "new_block") {
    const section = input.sections.find((s) => s.ref === r.section);
    return section ? { action, card: null, section: section.ref, item: null, column: null, evidence } : null;
  }
  const card = input.cards.find((c) => c.ref === r.card);
  if (!card) return null;
  const needsItem = action === "replace_item" || action === "after_item" || action === "cell" || action === "duplicate";
  const item = typeof r.item === "number" && Number.isInteger(r.item) && r.item >= 0 && r.item < card.items.length ? r.item : null;
  if (needsItem && item === null && action !== "duplicate") return null;
  if ((action === "table_row" || action === "cell") && card.kind !== "table") return null;
  const column = action === "cell" ? (card.header?.find((h) => h === r.column) ?? null) : null;
  if (action === "cell" && column === null) return null;
  return { action, card: card.ref, section: card.section, item: needsItem ? item : null, column, evidence };
}
