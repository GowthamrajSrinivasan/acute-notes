/**
 * #20 Phase C on the router path (the web default): "Ask AI to decide" asks the same AI step as with the local model, over the
 * router's top cards, and its answer becomes the dialog's candidates through the same code (`withOption`). Offline: the model's
 * answer is scripted, the cards' items are read with the hashed embedder (no model, no embedding).
 */
import { describe, expect, it, vi } from "vitest";
import type { AIRuntime } from "@/ai/runtime";
import type { SceneElement } from "@/domain/canvas/adapter";
import type { DocumentRecord } from "@/domain/types";
import { routeWithAI } from "./routeByAI";
import type { RouteCandidate, RouteResult } from "./router";

const docs = new Map<string, DocumentRecord>();
const scene: SceneElement[] = [{ id: "f1", type: "frame", name: "Security", x: 0, y: 0, width: 800, height: 600, isDeleted: false } as unknown as SceneElement];
function card(id: string, text: string, frameId?: string) {
  docs.set(`d_${id}`, { id: `d_${id}`, workspaceId: "ws", kind: "block", title: "", snapshot: [{ id: "b", type: "paragraph", props: {}, content: text }], createdAt: 1, updatedAt: 1 } as unknown as DocumentRecord);
  scene.push({ id, type: "embeddable", x: 0, y: 0, width: 300, height: 100, isDeleted: false, ...(frameId ? { frameId } : {}), customData: { acute: { kind: "rich-block", blockType: "text", documentId: `d_${id}` } } } as unknown as SceneElement);
}
card("k_keys", "API keys are rotated every thirty days by the platform team.", "f1");
card("k_loose", "Backups are kept for 7 days.");
const getDocument = (id: string) => docs.get(id) ?? null;

const candidate = (id: string, title: string): RouteCandidate => ({ id, descriptor: { title } as RouteCandidate["descriptor"], action: "insert_near", routing: 0.4, update: 0.9, scores: { semantic: 0, lexical: 0.4, section: 0, graph: 0, signal: 0 }, evidence: ["shares words"] });
const RESULT = { mode: "unanchored", decision: "NEEDS_CLARIFICATION", reason: "close call", candidates: [candidate("k_keys", "API keys"), candidate("k_loose", "Backups")], sections: [] } as unknown as RouteResult;
const answering = (answer: unknown) => ({ run: vi.fn(async () => ({ data: answer })) }) as unknown as AIRuntime & { run: ReturnType<typeof vi.fn> };

describe("#20 C — routeWithAI (the web path)", () => {
  it("a duplicate: the card that already says it comes first, as 'already says it', picked by the AI; loose cards are shown too", async () => {
    const runtime = answering({ card: "c1", action: "duplicate", item: 0, evidence: "API keys are rotated every thirty days" });
    const r = await routeWithAI({ result: RESULT, text: "Every month the platform team rotates the API keys.", scene, getDocument, runtime });
    expect(r!.decision).toBe("route");
    expect(r!.model).toMatchObject({ decision: "route", targets: ["k_keys"] });
    expect(r!.candidates[0]).toMatchObject({ id: "k_keys", action: "none" });
    expect(r!.candidates[0]!.claim?.intent).toBe("DUPLICATE");
    const sent = runtime.run.mock.calls[0]![1] as { cards: { ref: string; section: string }[]; sections: { ref: string }[] };
    expect(sent.cards.map((c) => c.section)).toEqual(["s1", "s0"]);
    expect(sent.sections.map((s) => s.ref)).toEqual(["s1", "s0"]);
  });

  it("a new card: decided NEW, never picked on the AI's say alone; no answer: null (the earlier step then runs)", async () => {
    const r = await routeWithAI({ result: RESULT, text: "x", scene, getDocument, runtime: answering({ card: "none", action: "new_block", section: "s1" }) });
    expect(r).toMatchObject({ decision: "NEW", model: { decision: "new", targets: [] } });
    expect(await routeWithAI({ result: RESULT, text: "x", scene, getDocument, runtime: answering({ card: "c7", action: "append" }) })).toBeNull();
  });
});
