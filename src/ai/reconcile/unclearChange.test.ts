/**
 * #20, the "unclear change" step (`unclearChange.ts`), offline with a scripted model: an escalation the wording rules couldn't place
 * becomes a small patch to the card's own words when every word it replaces is there exactly once; anything else stands.
 */
import { describe, expect, it, vi } from "vitest";
import type { ChangeSet } from "@/ai/changes/changeSet";
import type { AIRuntime } from "@/ai/runtime";
import type { SceneElement } from "@/domain/canvas/adapter";
import type { DocumentRecord, RichContent } from "@/domain/types";
import { objectContent, labelsByContainer } from "./objects";
import { editsOf, escalatedPair, patchFor, resolveUnclear } from "./unclearChange";

const CARD = "The gateway retries requests exactly five times.";
const DETAIL = `“${CARD}” → “Retries happen three times.” (too little of the claim is kept to tell what changed)`;
const content = (text: string): RichContent => [{ id: "b1", type: "paragraph", props: {}, content: text }] as RichContent;

const docs = new Map<string, DocumentRecord>();
const elements: SceneElement[] = [];
function card(id: string, text: string) {
  docs.set(`d_${id}`, { id: `d_${id}`, workspaceId: "ws", kind: "block", title: "", snapshot: content(text), createdAt: 1, updatedAt: 1 } as unknown as DocumentRecord);
  elements.push({ id, type: "embeddable", x: 0, y: 0, width: 300, height: 100, isDeleted: false, customData: { acute: { kind: "rich-block", blockType: "text", documentId: `d_${id}` } } } as unknown as SceneElement);
}
card("k_retries", CARD);
card("k_twice", "Backups run five times a day, five times a week.");
const scene = { elements, getDocument: (id: string) => docs.get(id) ?? null };
const contentOf = (id: string) => objectContent(elements.find((e) => e.id === id)!, labelsByContainer(elements), scene.getDocument)!;

const escalation = (target: string, intent: "UNCLEAR" | "CONTRADICTS" = "UNCLEAR") => ({
  target,
  name: target,
  apply: { kind: "update_block", target, content: content("Retries happen three times."), stableNodeKey: `key_${target}` },
  escalation: { intent, detail: DETAIL },
});
const SET = { changes: [], conflicts: [escalation("k_retries"), escalation("k_retries", "CONTRADICTS")], contentSource: { tier: "ai" } } as unknown as ChangeSet;
const answering = (edits: unknown) => ({ run: vi.fn(async (_t: string, input: { items: { id: string }[] }) => ({ data: { changes: input.items.map((i) => ({ id: i.id, edits })) } })) }) as unknown as AIRuntime & { run: ReturnType<typeof vi.fn> };

describe("#20 — the unclear-change step", () => {
  it("reads the escalation's two sentences and the model's edits", () => {
    expect(escalatedPair(DETAIL)).toEqual({ card: CARD, now: "Retries happen three times." });
    expect(escalatedPair("the card changed too much")).toBeNull();
    const input = { items: [{ id: "u1", card: "a", now: "b" }] };
    expect([...editsOf({ changes: [{ id: "u1", edits: [{ find: "five", replace: "three" }, { find: "", replace: "x" }] }, { id: "u9", edits: [] }] }, input)]).toEqual([["u1", [{ find: "five", replace: "three" }]]]);
  });

  it("a patch only when every word it replaces is there exactly once", () => {
    expect(patchFor("k_retries", contentOf("k_retries"), [{ find: "five", replace: "three" }])).toMatchObject({ kind: "patch_block", target: "k_retries", edits: [{ match: { text: "five" }, replacement: "three" }] });
    expect(patchFor("k_twice", contentOf("k_twice"), [{ find: "five", replace: "three" }])).toBeNull();
    expect(patchFor("k_retries", contentOf("k_retries"), [{ find: "seven", replace: "three" }])).toBeNull();
    expect(patchFor("k_retries", contentOf("k_retries"), [])).toBeNull();
  });

  it("the escalation stays a decision, its proposed version the card with the small edit and the card's key; a contradiction is untouched", async () => {
    const runtime = answering([{ find: "five", replace: "three" }]);
    const out = await resolveUnclear(SET, runtime, scene);
    expect(out.resolved).toBe(1);
    expect(out.set.changes).toEqual([]);
    const [unclear, contradiction] = out.set.conflicts!;
    expect(unclear!.apply).toMatchObject({ kind: "update_block", target: "k_retries", stableNodeKey: "key_k_retries", content: [{ content: "The gateway retries requests exactly three times." }] });
    expect(unclear!.escalation).toEqual({ intent: "UNCLEAR", detail: "AI suggests a small edit in the card's own words: “five” → “three”" });
    expect(contradiction).toEqual(SET.conflicts![1]);
    expect(runtime.run).toHaveBeenCalledTimes(1);
    expect(runtime.run.mock.calls[0]![1].items).toEqual([{ id: "u1", card: CARD, now: "Retries happen three times." }]);
  });

  it("no edit, an inexact edit, a failure or a time-out: the escalations stand", async () => {
    expect((await resolveUnclear(SET, answering([]), scene)).set).toBe(SET);
    expect((await resolveUnclear(SET, answering([{ find: "retries requests", replace: "x" }, { find: "seven", replace: "y" }]), scene)).set).toBe(SET);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const failing = { run: vi.fn(async () => { throw new Error("503"); }) } as unknown as AIRuntime;
    expect(await resolveUnclear(SET, failing, scene)).toMatchObject({ set: SET, failed: true });
    expect(await resolveUnclear(SET, { run: () => new Promise(() => undefined) } as unknown as AIRuntime, scene, { budgetMs: 20 })).toMatchObject({ set: SET, failed: true });
    warn.mockRestore();
  });
});

describe("#20 — the unclear-change step never rewrites", () => {
  it("an edit replacing the whole sentence, or more than half of it, is no patch", () => {
    expect(patchFor("k_retries", contentOf("k_retries"), [{ find: CARD.replace(/\.$/, ""), replace: "Retries happen three times" }])).toBeNull();
    expect(patchFor("k_retries", contentOf("k_retries"), [{ find: "retries requests exactly five times", replace: "x" }])).toBeNull();
    expect(patchFor("k_retries", contentOf("k_retries"), [{ find: "exactly five", replace: "exactly three" }])).not.toBeNull();
  });
});
